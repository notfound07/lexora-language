import type {
  Expression,
  FunctionDeclaration,
  Program,
  Statement,
  UntilStatement,
  WhileStatement
} from '../ast/nodes.js';
import { bindCallArguments, type ParameterSpec } from '../core/argument-binder.js';
import { LexoraError, LexoraRuntimeError } from '../core/errors.js';
import type { LoadedModule, ModuleGraph } from '../core/module-loader.js';
import type { SourceSpan } from '../core/types.js';
import { resolveShortBinding } from '../core/variable-binding.js';
import { Environment } from '../runtime/environment.js';
import { OperationRegistry } from '../runtime/registry.js';
import {
  cloneValue,
  valuesEqual,
  describeRuntimeType,
  formatValue,
  isNumericValue,
  makeDecimal,
  makeInteger,
  makeList,
  NOTHING_VALUE,
  type DictionaryValue,
  type RuntimeModuleNamespace,
  type RuntimeValue,
  type UserFunctionValue
} from '../runtime/values.js';
import { createStandardRegistry } from '../standard-library/stdlib.js';
import {
  Evaluator,
  resolvePossessiveBinding,
  type EvaluatedCallArgument
} from './evaluator.js';

export interface TraceEvent { kind:Statement['kind']; span:SourceSpan; depth:number }
export interface ExecutionControls {
  readonly signal?: AbortSignal | undefined;
  readonly maxSteps?: number | undefined;
  readonly maxOutput?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly trace?: ((event:TraceEvent)=>void) | undefined;
}
export interface InterpreterOptions extends ExecutionControls {
  readonly maxLoopIterations?: number | undefined;
  readonly maxRecursionDepth?: number | undefined;
  readonly output?: ((line: string) => void) | undefined;
  readonly registry?: OperationRegistry | undefined;
}

type ControlFlow =
  | { readonly kind: 'normal' }
  | { readonly kind: 'break' }
  | { readonly kind: 'continue' }
  | { readonly kind: 'return'; readonly value: RuntimeValue };

const FLOW_NORMAL: ControlFlow = { kind: 'normal' };
const FLOW_BREAK: ControlFlow = { kind: 'break' };
const FLOW_CONTINUE: ControlFlow = { kind: 'continue' };

/**
 * Tree-walking AST interpreter for Lexora with lexical scopes,
 * value semantics, explicit operation registry, and configurable safety limits.
 */
export class Interpreter {
  private readonly maxLoopIterations: number;
  private readonly maxRecursionDepth: number;
  private readonly output: (line: string) => void;
  private readonly registry: OperationRegistry;
  private readonly evaluator: Evaluator;

  private totalLoopIterations = 0;
  private recursionDepth = 0;

  private steps=0;
  private outputSize=0;
  private calls=0;
  private peakDepth=0;
  private deadline=Infinity;
  private readonly controls:ExecutionControls;

  public get profile(){
    return {steps:this.steps,calls:this.calls,loops:this.totalLoopIterations,depth:this.peakDepth,output:this.outputSize};
  }

  private resetBudget(){
    this.steps=this.totalLoopIterations=this.recursionDepth=this.outputSize=this.calls=this.peakDepth=0;
    this.deadline=this.controls.timeoutMs===undefined ? Infinity : Date.now()+this.controls.timeoutMs;
  }

  private guard(span:SourceSpan){
    if(this.controls.signal?.aborted)throw new LexoraRuntimeError('LEX-RUN-006','Execution cancelled.',span);
    if(++this.steps>(this.controls.maxSteps??1_000_000))throw new LexoraRuntimeError('LEX-RUN-006','Execution step limit exceeded.',span);
    if(this.deadline!==Infinity && Date.now()>=this.deadline)throw new LexoraRuntimeError('LEX-RUN-006','Execution timed out.',span);
  }

  constructor(options: InterpreterOptions = {}) {
    this.controls=options;
    this.maxLoopIterations = options.maxLoopIterations ?? 10_000;
    this.maxRecursionDepth = options.maxRecursionDepth ?? 100;
    this.output = options.output ?? ((line: string) => process.stdout.write(`${line}\n`));
    this.registry = options.registry ?? createStandardRegistry();
    this.evaluator = new Evaluator(
      (callee, calleeSpan, args, callSpan, env, moduleAlias, moduleSpan) =>
        this.invokeFunction(callee, calleeSpan, args, callSpan, env, moduleAlias, moduleSpan)
    );
  }

  public execute(program: Program, globalEnv = new Environment()): void {
    this.resetBudget();
    this.executeModuleStatements(program, globalEnv);
  }

  /**
   * Executes a pre-validated ModuleGraph once per canonical module in topological
   * dependency order, keeping module environments isolated and caching exports while
   * sharing safety budgets across modules.
   */
  public executeGraph(graph: ModuleGraph): void {
    this.resetBudget();
    const moduleCache = new Map<string, RuntimeModuleNamespace>();

    for (const canonicalPath of graph.initializationOrder) {
      const loaded = graph.modulesByCanonicalPath.get(canonicalPath)!;
      const isEntry = canonicalPath === graph.entryCanonicalPath;
      const moduleEnv = this.executeSingleModule(loaded, moduleCache);
      if (!isEntry) {
        const exportedFunctions = new Map<string, UserFunctionValue>();
        for (const stmt of loaded.program.statements) {
          if (stmt.kind === 'FunctionDeclaration') {
            const fnVal = moduleEnv.resolveFunction(stmt.name);
            if (fnVal) {
              exportedFunctions.set(stmt.name, fnVal);
            }
          }
        }
        moduleCache.set(canonicalPath, {
          alias: loaded.displayPath,
          canonicalPath,
          exportedFunctions
        });
      }
    }
  }

  private executeSingleModule(
    loaded: LoadedModule,
    moduleCache: ReadonlyMap<string, RuntimeModuleNamespace>
  ): Environment {
    const moduleEnv = new Environment();
    for (const edge of loaded.imports) {
      const dependencyNamespace = moduleCache.get(edge.targetCanonicalPath);
      if (!dependencyNamespace) {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Imported module '${edge.statement.modulePath}' was not initialized.`,
          edge.statement.span
        );
      }
      moduleEnv.defineModule(edge.statement.alias, {
        ...dependencyNamespace,
        alias: edge.statement.alias
      });
    }
    this.executeModuleStatements(loaded.program, moduleEnv);
    return moduleEnv;
  }

  private executeModuleStatements(program: Program, globalEnv: Environment): void {
    // Pass 1: register top-level functions for hoisting and mutual recursion
    for (const stmt of program.statements) {
      if (stmt.kind === 'FunctionDeclaration') {
        globalEnv.defineFunction(this.createUserFunction(stmt, globalEnv));
      }
    }

    // Pass 2: execute top-level statements
    for (const stmt of program.statements) {
      if (stmt.kind === 'FunctionDeclaration' || stmt.kind === 'ImportStatement') {
        continue;
      }
      const flow = this.executeStatement(stmt, globalEnv);
      if (flow.kind !== 'normal') {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Unexpected '${flow.kind}' control flow at top level.`,
          stmt.span
        );
      }
    }
  }

  private executeBlock(statements: readonly Statement[], env: Environment): ControlFlow {
    for (const stmt of statements) {
      const flow = this.executeStatement(stmt, env);
      if (flow.kind !== 'normal') {
        return flow;
      }
    }
    return FLOW_NORMAL;
  }

  private executeStatement(stmt: Statement, env: Environment): ControlFlow {
    if(stmt.kind==='ShortBindingStatement'){
      return this.executeStatement(stmt.resolved ?? resolveShortBinding(stmt,env),env);
    }
    this.guard(stmt.span);
    this.controls.trace?.({kind:stmt.kind,span:stmt.span,depth:this.recursionDepth});
    switch (stmt.kind) {
      case 'OutputStatement': {
        const value = this.evaluator.evaluate(stmt.expression, env);
        const line=formatValue(value);
        this.outputSize+=line.length+1;
        if(this.outputSize>(this.controls.maxOutput??4_194_304))throw new LexoraRuntimeError('LEX-RUN-006','Output limit exceeded.',stmt.span);
        this.output(line);
        return FLOW_NORMAL;
      }

      case 'VarDeclarationStatement': {
        const value = this.evaluator.evaluate(stmt.initializer, env);
        env.defineVariable(stmt.name, value, stmt.constant);
        return FLOW_NORMAL;
      }

      case 'VarAssignmentStatement': {
        const value = this.evaluator.evaluate(stmt.value, env);
        env.assignVariable(stmt.name, value, stmt.nameSpan);
        return FLOW_NORMAL;
      }

      case 'PropertyAssignmentStatement': {
        if (env.resolveModule(stmt.segments[0]!.name)) {
          throw new LexoraRuntimeError(
            'LEX-RUN-009',
            `Cannot modify imported module '${stmt.segments[0]!.name}'. Imported module namespaces are read-only.`,
            stmt.segments[0]!.span
          );
        }
        const value = this.evaluator.evaluate(stmt.value, env);
        const resolved = resolvePossessiveBinding(stmt.segments, env);
        if (resolved.kind === 'variable') {
          env.assignVariable(resolved.name, value, stmt.span);
          return FLOW_NORMAL;
        }

        env.assertWritable(resolved.baseName, stmt.span);
        const props = resolved.properties;
        let currentLabel = resolved.baseName;
        if (resolved.baseValue.kind !== 'dictionary') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `Cannot set property '${props[0]!.name}' on '${currentLabel}' (${describeRuntimeType(resolved.baseValue)}). Expected a dictionary.`,
            props[0]!.span,
            `Ensure '${currentLabel}' holds a dictionary before updating '${props[0]!.name}'.`
          );
        }
        let current: DictionaryValue = resolved.baseValue;

        const fullPath = stmt.segments.map((s) => s.name).join("'s ");
        for (let i = 0; i < props.length - 1; i++) {
          const seg = props[i]!;
          if (!current.entries.has(seg.name)) {
            throw new LexoraRuntimeError(
              'LEX-RUN-009',
              `Dictionary '${currentLabel}' has no key '${seg.name}' while setting '${fullPath}'.`,
              seg.span,
              `Initialize '${currentLabel}'s ${seg.name}' as a dictionary first.`
            );
          }
          const next = current.entries.get(seg.name)!;
          currentLabel = `${currentLabel}'s ${seg.name}`;
          if (next.kind !== 'dictionary') {
            throw new LexoraRuntimeError(
              'LEX-RUN-002',
              `Cannot access property '${props[i + 1]!.name}' on '${currentLabel}' (${describeRuntimeType(next)}). Expected a dictionary.`,
              props[i + 1]!.span,
              `Ensure '${currentLabel}' holds a nested dictionary.`
            );
          }
          current = next;
        }

        const finalSeg = props[props.length - 1]!;
        current.entries.set(finalSeg.name, cloneValue(value));
        return FLOW_NORMAL;
      }

      case 'AddToStatement': {
        const current = env.getVariable(stmt.target, stmt.targetSpan);
        const addVal = this.evaluator.evaluate(stmt.value, env);

        if (current.kind === 'list') {
          // Frames own their lists. Readers and assignments copy at value boundaries.
          env.assertWritable(stmt.target,stmt.targetSpan);
          if(current.elements.length>=100_000)throw new LexoraRuntimeError('LEX-RUN-006','List exceeds 100000 elements.',stmt.span);
          current.elements.push(cloneValue(addVal));
          if(env.getVariable(stmt.target,stmt.targetSpan)!==current)env.assignVariable(stmt.target,current,stmt.targetSpan);
          return FLOW_NORMAL;
        }

        if (stmt.mode === 'append_only') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `Cannot append to '${stmt.target}' because it holds ${describeRuntimeType(current)}, not a list.`,
            stmt.span
          );
        }

        if (isNumericValue(current) && isNumericValue(addVal)) {
          const sum = current.value + addVal.value;
          if (!Number.isFinite(sum)) {
            throw new LexoraRuntimeError('LEX-RUN-001', 'Numeric overflow.', stmt.span);
          }
          const next =
            current.kind === 'integer' && addVal.kind === 'integer'
              ? makeInteger(sum)
              : makeDecimal(sum);
          env.assignVariable(stmt.target, next, stmt.targetSpan);
          return FLOW_NORMAL;
        }

        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Cannot add ${describeRuntimeType(addVal)} to '${stmt.target}' (${describeRuntimeType(current)}).`,
          stmt.span
        );
      }

      case 'CompoundMathStatement': {
        const current = env.getVariable(stmt.target, stmt.targetSpan);
        const operand = this.evaluator.evaluate(stmt.operand, env);

        if (!isNumericValue(current) || !isNumericValue(operand)) {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `Numeric update requires numbers, got ${describeRuntimeType(current)} and ${describeRuntimeType(operand)}.`,
            stmt.span
          );
        }

        if (stmt.operator === '/' && operand.value === 0) {
          throw new LexoraRuntimeError(
            'LEX-RUN-001',
            'Division by zero is not allowed.',
            stmt.span
          );
        }

        let res: number;
        switch (stmt.operator) {
          case '+':
            res = current.value + operand.value;
            break;
          case '-':
            res = current.value - operand.value;
            break;
          case '*':
            res = current.value * operand.value;
            break;
          case '/':
            res = current.value / operand.value;
            break;
        }

        if (!Number.isFinite(res)) {
          throw new LexoraRuntimeError('LEX-RUN-001', 'Numeric overflow.', stmt.span);
        }

        const next =
          stmt.operator === '/'
            ? Number.isInteger(res)
              ? makeInteger(res)
              : makeDecimal(res)
            : current.kind === 'integer' && operand.kind === 'integer'
              ? makeInteger(res)
              : makeDecimal(res);
        env.assignVariable(stmt.target, next, stmt.targetSpan);
        return FLOW_NORMAL;
      }

      case 'IfStatement': {
        const subject = stmt.subject && this.evaluator.evaluate(stmt.subject, env);
        for (const branch of stmt.branches) {
          const cond = this.evaluator.evaluate(branch.condition, env);
          if (subject) {
            if (valuesEqual(subject,cond)) return this.executeBlock(branch.body, env.createChild());
            continue;
          }
          if (cond.kind !== 'boolean') {
            throw new LexoraRuntimeError(
              'LEX-RUN-002',
              `Condition in 'If' must evaluate to a boolean, got ${describeRuntimeType(cond)}.`,
              branch.condition.span
            );
          }
          if (cond.value) {
            return this.executeBlock(branch.body, env.createChild());
          }
        }
        if (stmt.elseBranch) {
          return this.executeBlock(stmt.elseBranch, env.createChild());
        }
        return FLOW_NORMAL;
      }

      case 'RepeatStatement': {
        const countVal = this.evaluator.evaluate(stmt.count, env);
        if (countVal.kind !== 'integer') {
          throw new LexoraRuntimeError(
            'LEX-RUN-003',
            `Repeat count must be an integer, got ${describeRuntimeType(countVal)}.`,
            stmt.count.span
          );
        }
        if (countVal.value < 0) {
          throw new LexoraRuntimeError(
            'LEX-RUN-003',
            `Repeat count cannot be negative (${countVal.value}).`,
            stmt.count.span,
            'Provide a repeat count of 0 or greater.'
          );
        }

        for (let i = 0; i < countVal.value; i++) {
          this.countLoopIteration(stmt.span);
          const flow = this.executeBlock(stmt.body, env.createChild());
          if (flow.kind === 'continue') continue;
          if (flow.kind === 'break') return FLOW_NORMAL;
          if (flow.kind === 'return') return flow;
        }
        return FLOW_NORMAL;
      }

      case 'ForEachStatement': {
        const iterVal = this.evaluator.evaluate(stmt.iterable, env);
        if (stmt.range) {
          const end = this.evaluator.evaluate(stmt.range.end, env);
          const step = stmt.range.step ? this.evaluator.evaluate(stmt.range.step,env) : makeInteger(1);
          if (iterVal.kind !== 'integer' || end.kind !== 'integer' || step.kind !== 'integer' ||
              ![iterVal.value,end.value,step.value].every(Number.isSafeInteger) || step.value === 0) {
            throw new LexoraRuntimeError('LEX-RUN-003','Use safe integer bounds and a nonzero step.',stmt.span);
          }
          const up = iterVal.value <= end.value;
          const delta = (up ? 1 : -1) * Math.abs(step.value);
          for (let i=iterVal.value; up ? i<=end.value : i>=end.value; i+=delta) {
            this.countLoopIteration(stmt.span);
            const local=env.createChild();
            local.defineVariable(stmt.itemName,makeInteger(i));
            const flow=this.executeBlock(stmt.body,local);
            if (flow.kind==='break') break;
            if (flow.kind==='return') return flow;
          }
          return FLOW_NORMAL;
        }
        if (iterVal.kind !== 'list') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `'For each' requires a list, got ${describeRuntimeType(iterVal)}.`,
            stmt.iterable.span
          );
        }

        // Identifier evaluation already returns a deep copy. Other expressions
        // can come from host operations, so retain their defensive snapshot.
        const snapshot = stmt.iterable.kind === 'IdentifierExpr'
          ? iterVal.elements : iterVal.elements.map(cloneValue);
        for (let i = 0; i < snapshot.length; i++) {
          const item = snapshot[stmt.reverse ? snapshot.length - i - 1 : i]!;
          this.countLoopIteration(stmt.span);
          const loopEnv = env.createChild();
          loopEnv.defineVariable(stmt.itemName, item);
          const flow = this.executeBlock(stmt.body, loopEnv);
          if (flow.kind === 'continue') continue;
          if (flow.kind === 'break') return FLOW_NORMAL;
          if (flow.kind === 'return') return flow;
        }
        return FLOW_NORMAL;
      }

      case 'WhileStatement':
        return this.executeConditionLoop(stmt, env, false);

      case 'UntilStatement':
        return this.executeConditionLoop(stmt, env, true);

      case 'BreakStatement':
        return FLOW_BREAK;

      case 'ContinueStatement':
        return FLOW_CONTINUE;

      case 'FunctionDeclaration': {
        env.defineFunction(this.createUserFunction(stmt, env));
        return FLOW_NORMAL;
      }

      case 'ImportStatement': {
        if (!env.resolveModule(stmt.alias)) {
          throw new LexoraRuntimeError(
            'LEX-RUN-008',
            `Module '${stmt.modulePath}' was not initialized; execute programs with imports through runSource().`,
            stmt.span
          );
        }
        return FLOW_NORMAL;
      }

      case 'CallStatement': {
        const args: EvaluatedCallArgument[] = stmt.args.map((arg) => ({
          name: arg.name,
          nameSpan: arg.nameSpan,
          value: this.evaluator.evaluate(arg.value, env),
          span: arg.span
        }));
        this.invokeFunction(
          stmt.callee,
          stmt.calleeSpan,
          args,
          stmt.span,
          env,
          stmt.moduleAlias,
          stmt.moduleSpan
        );
        return FLOW_NORMAL;
      }

      case 'ReturnStatement': {
        const value = stmt.value ? this.evaluator.evaluate(stmt.value, env) : NOTHING_VALUE;
        return { kind: 'return', value: cloneValue(value) };
      }
    }
  }

  private executeConditionLoop(
    stmt: WhileStatement | UntilStatement,
    env: Environment,
    stopWhenTrue: boolean
  ): ControlFlow {
    const keyword = stopWhenTrue ? 'Until' : 'While';
    while (true) {
      const cond = this.evaluator.evaluate(stmt.condition, env);
      if (cond.kind !== 'boolean') {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Condition in '${keyword}' must evaluate to a boolean, got ${describeRuntimeType(cond)}.`,
          stmt.condition.span
        );
      }
      if (cond.value === stopWhenTrue) {
        return FLOW_NORMAL;
      }
      this.countLoopIteration(stmt.span);
      const flow = this.executeBlock(stmt.body, env.createChild());
      if (flow.kind === 'continue') continue;
      if (flow.kind === 'break') return FLOW_NORMAL;
      if (flow.kind === 'return') return flow;
    }
  }

  private countLoopIteration(span: SourceSpan): void {
    this.guard(span);
    this.totalLoopIterations += 1;
    if (this.totalLoopIterations > this.maxLoopIterations) {
      throw new LexoraRuntimeError(
        'LEX-RUN-006',
        `Maximum loop iteration limit (${this.maxLoopIterations}) exceeded.`,
        span,
        'Check for excessively large or deeply nested loops.'
      );
    }
  }

  private createUserFunction(stmt: FunctionDeclaration, closure: Environment): UserFunctionValue {
    return {
      kind: 'function',
      name: stmt.name,
      params: stmt.params.map((p) => p.name),
      paramDefinitions: stmt.params,
      body: stmt.body,
      closure
    };
  }

  private invokeFunction(
    callee: string,
    calleeSpan: SourceSpan,
    args: readonly EvaluatedCallArgument[],
    callSpan: SourceSpan,
    env: Environment,
    moduleAlias?: string,
    moduleSpan?: SourceSpan
  ): RuntimeValue {
    if (moduleAlias !== undefined) {
      const mod = env.resolveModule(moduleAlias);
      if (!mod) {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Module '${moduleAlias}' is not imported at runtime.`,
          moduleSpan ?? calleeSpan
        );
      }
      const exportedFn = mod.exportedFunctions.get(callee);
      if (!exportedFn) {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Module '${moduleAlias}' does not export function '${callee}'.`,
          calleeSpan
        );
      }
      return this.invokeUserFunction(exportedFn, `${moduleAlias}'s ${callee}`, args, callSpan);
    }

    const userFn = env.resolveFunction(callee);
    if (userFn) {
      return this.invokeUserFunction(userFn, callee, args, callSpan);
    }

    const builtin = this.registry.get(callee);
    if (builtin) {
      const paramSpecs: ParameterSpec[] = builtin.params.map((name) => ({
        name,
        hasDefault: false
      }));
      const boundSlots = bindCallArguments(callee, paramSpecs, args, callSpan, {
        mode: 'runtime',
        calleeLabel: 'Operation'
      });
      const orderedArgs = boundSlots.map((slot) =>
        slot.source === 'argument' ? slot.arg.value : NOTHING_VALUE
      );
      return cloneValue(builtin.execute(orderedArgs, callSpan, (fn,values)=>{
        // A deferred web request starts a new loop budget, unlike nested callbacks.
        if ((callee==='route'||callee==='middleware') && this.recursionDepth===0) this.resetBudget();
        if(fn.kind!=='function') throw new LexoraRuntimeError('LEX-RUN-002','Expected a callback function.',callSpan);
        return this.invokeUserFunction(fn,fn.name,values.map(value=>({value,span:callSpan})),callSpan);
      }));
    }
    const ref=env.resolveVariableWithDistance(callee)?.value;
    if (ref?.kind==='function') return this.invokeUserFunction(ref,callee,args,callSpan);
    if (ref) throw new LexoraRuntimeError('LEX-RUN-002',"The value '"+callee+"' is not callable.",callSpan);

    throw new LexoraRuntimeError(
      'LEX-RUN-008',
      `Function '${callee}' is not registered or defined.`,
      calleeSpan
    );
  }

  private invokeUserFunction(
    userFn: UserFunctionValue,
    callLabel: string,
    args: readonly EvaluatedCallArgument[],
    callSpan: SourceSpan
  ): RuntimeValue {
    const paramSpecs: readonly (ParameterSpec & {
      readonly defaultValue?: Expression | undefined;
    })[] = userFn.paramDefinitions
      ? userFn.paramDefinitions.map((param) => ({
          name: param.name,
          span: param.span,
          rest: !!param.rest,
          hasDefault: param.defaultValue !== undefined,
          defaultValue: param.defaultValue
        }))
      : userFn.params.map((name) => ({
          name,
          span: undefined,
          hasDefault: false,
          defaultValue: undefined
        }));

    const boundSlots = bindCallArguments(callLabel, paramSpecs, args, callSpan, {
      mode: 'runtime',
      calleeLabel: 'Function'
    });

    this.calls++;
    this.recursionDepth += 1;
    this.peakDepth=Math.max(this.peakDepth,this.recursionDepth);
    if (this.recursionDepth > this.maxRecursionDepth) {
      this.recursionDepth -= 1;
      throw new LexoraRuntimeError(
        'LEX-RUN-007',
        `Maximum recursion depth (${this.maxRecursionDepth}) exceeded while calling '${callLabel}'.`,
        callSpan,
        'Verify your recursive base case so the function terminates.'
      );
    }

    try {
      const fnEnv = userFn.closure.createChild();
      for (const slot of boundSlots) {
        const rawValue = slot.source === 'rest' ? makeList(slot.args.map(a=>a.value)) :
          slot.source === 'argument'
            ? slot.arg.value
            : this.evaluator.evaluate(slot.param.defaultValue!, userFn.closure);
        fnEnv.defineVariable(slot.param.name,rawValue);
      }

      const flow = this.executeBlock(userFn.body, fnEnv);
      if (flow.kind === 'return') {
        return flow.value;
      }
      if (flow.kind === 'break' || flow.kind === 'continue') {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Unexpected '${flow.kind === 'break' ? 'Break' : 'Continue'}' across function boundary.`,
          callSpan
        );
      }
      return NOTHING_VALUE;
    } catch(error) {
      const diagnostic=error instanceof RangeError ? new LexoraRuntimeError('LEX-RUN-007','Call stack exhausted.',callSpan) : error;
      if(diagnostic instanceof LexoraError && diagnostic.frames.length<32)diagnostic.frames.push({name:callLabel,span:callSpan});
      throw diagnostic;
    } finally {
      this.recursionDepth -= 1;
    }
  }
}
