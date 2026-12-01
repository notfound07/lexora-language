import type { Program, Statement } from '../ast/nodes.js';
import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { Environment } from '../runtime/environment.js';
import { OperationRegistry } from '../runtime/registry.js';
import {
  cloneValue,
  describeRuntimeType,
  formatValue,
  isNumericValue,
  makeDecimal,
  makeInteger,
  makeList,
  NOTHING_VALUE,
  type RuntimeValue
} from '../runtime/values.js';
import { createStandardRegistry } from '../standard-library/stdlib.js';
import { Evaluator } from './evaluator.js';

export interface InterpreterOptions {
  readonly maxLoopIterations?: number | undefined;
  readonly maxRecursionDepth?: number | undefined;
  readonly output?: ((line: string) => void) | undefined;
  readonly registry?: OperationRegistry | undefined;
}

class ReturnSignal {
  constructor(public readonly value: RuntimeValue) {}
}

/**
 * Tree-walking AST interpreter for Lexora V0.1 with lexical scopes,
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

  constructor(options: InterpreterOptions = {}) {
    this.maxLoopIterations = options.maxLoopIterations ?? 10_000;
    this.maxRecursionDepth = options.maxRecursionDepth ?? 100;
    this.output = options.output ?? ((line: string) => process.stdout.write(`${line}\n`));
    this.registry = options.registry ?? createStandardRegistry();
    this.evaluator = new Evaluator((callee, calleeSpan, args, callSpan, env) =>
      this.invokeFunction(callee, calleeSpan, args, callSpan, env)
    );
  }

  public execute(program: Program): void {
    this.totalLoopIterations = 0;
    this.recursionDepth = 0;
    const globalEnv = new Environment();

    // Pass 1: register top-level functions for hoisting and mutual recursion
    for (const stmt of program.statements) {
      if (stmt.kind === 'FunctionDeclaration') {
        globalEnv.defineFunction({
          kind: 'function',
          name: stmt.name,
          params: stmt.params.map((p) => p.name),
          body: stmt.body,
          closure: globalEnv
        });
      }
    }

    // Pass 2: execute top-level statements
    for (const stmt of program.statements) {
      if (stmt.kind === 'FunctionDeclaration') {
        continue;
      }
      this.executeStatement(stmt, globalEnv);
    }
  }

  private executeBlock(statements: readonly Statement[], env: Environment): void {
    for (const stmt of statements) {
      this.executeStatement(stmt, env);
    }
  }

  private executeStatement(stmt: Statement, env: Environment): void {
    switch (stmt.kind) {
      case 'OutputStatement': {
        const value = this.evaluator.evaluate(stmt.expression, env);
        this.output(formatValue(value));
        return;
      }

      case 'VarDeclarationStatement': {
        const value = this.evaluator.evaluate(stmt.initializer, env);
        env.defineVariable(stmt.name, value);
        return;
      }

      case 'VarAssignmentStatement': {
        const value = this.evaluator.evaluate(stmt.value, env);
        env.assignVariable(stmt.name, value, stmt.nameSpan);
        return;
      }

      case 'AddToStatement': {
        const current = env.getVariable(stmt.target, stmt.targetSpan);
        const addVal = this.evaluator.evaluate(stmt.value, env);

        if (current.kind === 'list') {
          const nextList = makeList([...current.elements, addVal]);
          env.assignVariable(stmt.target, nextList, stmt.targetSpan);
          return;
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
          return;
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
        return;
      }

      case 'IfStatement': {
        for (const branch of stmt.branches) {
          const cond = this.evaluator.evaluate(branch.condition, env);
          if (cond.kind !== 'boolean') {
            throw new LexoraRuntimeError(
              'LEX-RUN-002',
              `Condition in 'If' must evaluate to a boolean, got ${describeRuntimeType(cond)}.`,
              branch.condition.span
            );
          }
          if (cond.value) {
            this.executeBlock(branch.body, env.createChild());
            return;
          }
        }
        if (stmt.elseBranch) {
          this.executeBlock(stmt.elseBranch, env.createChild());
        }
        return;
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
          this.executeBlock(stmt.body, env.createChild());
        }
        return;
      }

      case 'ForEachStatement': {
        const iterVal = this.evaluator.evaluate(stmt.iterable, env);
        if (iterVal.kind !== 'list') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `'For each' requires a list, got ${describeRuntimeType(iterVal)}.`,
            stmt.iterable.span
          );
        }

        // Iterate over snapshot copy for predictable value semantics
        const snapshot = iterVal.elements.map(cloneValue);
        for (const item of snapshot) {
          this.countLoopIteration(stmt.span);
          const loopEnv = env.createChild();
          loopEnv.defineVariable(stmt.itemName, item);
          this.executeBlock(stmt.body, loopEnv);
        }
        return;
      }

      case 'FunctionDeclaration': {
        env.defineFunction({
          kind: 'function',
          name: stmt.name,
          params: stmt.params.map((p) => p.name),
          body: stmt.body,
          closure: env
        });
        return;
      }

      case 'CallStatement': {
        const args = stmt.args.map((arg) => this.evaluator.evaluate(arg, env));
        this.invokeFunction(stmt.callee, stmt.calleeSpan, args, stmt.span, env);
        return;
      }

      case 'ReturnStatement': {
        const value = stmt.value ? this.evaluator.evaluate(stmt.value, env) : NOTHING_VALUE;
        throw new ReturnSignal(cloneValue(value));
      }
    }
  }

  private countLoopIteration(span: SourceSpan): void {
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

  private invokeFunction(
    callee: string,
    calleeSpan: SourceSpan,
    args: readonly RuntimeValue[],
    callSpan: SourceSpan,
    env: Environment
  ): RuntimeValue {
    const userFn = env.resolveFunction(callee);
    if (userFn) {
      if (args.length !== userFn.params.length) {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Function '${callee}' expects ${userFn.params.length} argument(s), got ${args.length}.`,
          callSpan
        );
      }

      this.recursionDepth += 1;
      if (this.recursionDepth > this.maxRecursionDepth) {
        this.recursionDepth -= 1;
        throw new LexoraRuntimeError(
          'LEX-RUN-007',
          `Maximum recursion depth (${this.maxRecursionDepth}) exceeded while calling '${callee}'.`,
          callSpan,
          'Verify your recursive base case so the function terminates.'
        );
      }

      const fnEnv = userFn.closure.createChild();
      for (let i = 0; i < userFn.params.length; i++) {
        fnEnv.defineVariable(userFn.params[i]!, cloneValue(args[i]!));
      }

      try {
        this.executeBlock(userFn.body, fnEnv);
        return NOTHING_VALUE;
      } catch (err: unknown) {
        if (err instanceof ReturnSignal) {
          return err.value;
        }
        throw err;
      } finally {
        this.recursionDepth -= 1;
      }
    }

    const builtin = this.registry.get(callee);
    if (builtin) {
      if (args.length !== builtin.params.length) {
        throw new LexoraRuntimeError(
          'LEX-RUN-008',
          `Operation '${callee}' expects ${builtin.params.length} argument(s), got ${args.length}.`,
          callSpan
        );
      }
      return cloneValue(builtin.execute(args, callSpan));
    }

    throw new LexoraRuntimeError(
      'LEX-RUN-008',
      `Function '${callee}' is not registered or defined.`,
      calleeSpan
    );
  }
}
