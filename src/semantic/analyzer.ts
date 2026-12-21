import type {
  CallArgument,
  Expression,
  FunctionDeclaration,
  PossessiveSegment,
  Program,
  Statement
} from '../ast/nodes.js';
import {
  bindCallArguments,
  validateFunctionParameters,
  type ParameterSpec
} from '../core/argument-binder.js';
import { LexoraSemanticError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { resolveUnquotedValue, resolveShortBinding } from '../core/variable-binding.js';
import {
  ScopeManager,
  TYPE_BOOLEAN,
  TYPE_DECIMAL,
  TYPE_DICTIONARY,
  TYPE_INTEGER,
  TYPE_NOTHING,
  TYPE_NUMBER,
  TYPE_STRING,
  TYPE_UNKNOWN,
  formatType,
  makeListType,
  type FunctionSymbol,
  type LexoraType,
  type ModuleFunctionExportSymbol,
  type ModuleSymbol,
  type VariableSymbol
} from './scopes.js';
import { TypeChecker, isNumericType, isUnknown, joinTypes } from './type-checker.js';

export interface BuiltinSignature {
  readonly name: string;
  readonly params: readonly string[];
  readonly returnType: LexoraType;
}

export type ImportedModuleExports = Omit<ModuleSymbol, 'kind' | 'alias' | 'span'>;

export interface AnalyzeModuleResult {
  readonly exportedFunctions: ReadonlyMap<string, ModuleFunctionExportSymbol>;
  readonly privateVariableNames: ReadonlySet<string>;
  readonly privateFunctionNames: ReadonlySet<string>;
  readonly privateImportAliases: ReadonlySet<string>;
}

/**
 * Performs static semantic analysis across a parsed Lexora Program:
 * lexical scope verification, function hoisting & signature checks,
 * return placement validation, and static type checking.
 */
export class SemanticAnalyzer {
  private readonly builtins: readonly BuiltinSignature[];

  constructor(builtins: readonly BuiltinSignature[] = []) {
    this.builtins = builtins;
  }

  public analyze(
    program: Program,
    importedModules?: ReadonlyMap<string, ImportedModuleExports>
  ): AnalyzeModuleResult {
    const scopes = new ScopeManager();
    const types = new TypeChecker();
    const exportedFunctions = new Map<string, ModuleFunctionExportSymbol>();
    const privateFunctionNames = new Set<string>();
    const privateImportAliases = new Set<string>();

    for (const builtin of this.builtins) {
      scopes.globalScope.defineFunction({
        kind: 'function',
        name: builtin.name,
        params: builtin.params,
        paramSpecs: builtin.params.map((name) => ({ name, hasDefault: false })),
        returnType: builtin.returnType,
        span: undefined,
        isBuiltin: true
      });
    }

    // Pass 0: register top-level module imports cleanly in declaration order
    for (const stmt of program.statements) {
      if (stmt.kind === 'ImportStatement') {
        const loaded = importedModules?.get(stmt.alias);
        if (!loaded) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            `Module '${stmt.modulePath}' for import '${stmt.alias}' was not loaded.`,
            stmt.span,
            "Run or check files containing 'Import' through checkSource(), runSource(), or the Lexora CLI."
          );
        }
        scopes.globalScope.defineModule({
          kind: 'module',
          alias: stmt.alias,
          span: stmt.aliasSpan,
          exportedFunctions: loaded.exportedFunctions,
          privateVariableNames: loaded.privateVariableNames,
          privateFunctionNames: loaded.privateFunctionNames,
          privateImportAliases: loaded.privateImportAliases
        });
        privateImportAliases.add(stmt.alias);
      }
    }

    // Pass 1: hoist top-level function declarations for forward/mutual recursion and export table
    for (const stmt of program.statements) {
      if (stmt.kind === 'FunctionDeclaration') {
        const fnSym = this.registerFunctionSignature(stmt, scopes);
        exportedFunctions.set(fnSym.name, {
          kind: 'function',
          name: fnSym.name,
          params: fnSym.params,
          paramSpecs: fnSym.paramSpecs ?? fnSym.params.map((name) => ({ name, hasDefault: false })),
          returnType: fnSym.returnType,
          span: fnSym.span
        });
      }
    }

    // Pass 2: analyze statements and function bodies
    for (const stmt of program.statements) {
      this.analyzeStatement(
        stmt,
        scopes,
        types,
        stmt.kind === 'FunctionDeclaration' || stmt.kind === 'ImportStatement',
        privateFunctionNames
      );
    }

    return {
      exportedFunctions,
      privateVariableNames: new Set(scopes.globalScope.variables.keys()),
      privateFunctionNames,
      privateImportAliases
    };
  }

  private registerFunctionSignature(stmt: FunctionDeclaration, scopes: ScopeManager): FunctionSymbol {
    const paramSpecs: ParameterSpec[] = stmt.params.map((param) => ({
      name: param.name,
      span: param.span,
      rest: !!param.rest,
      hasDefault: param.defaultValue !== undefined
    }));
    validateFunctionParameters(stmt.name, paramSpecs, stmt.nameSpan);

    const fnSymbol: FunctionSymbol = {
      kind: 'function',
      name: stmt.name,
      params: paramSpecs.map((p) => p.name),
      paramSpecs,
      returnType: TYPE_UNKNOWN,
      span: stmt.nameSpan,
      isBuiltin: false
    };
    scopes.current.defineFunction(fnSymbol);
    return fnSymbol;
  }

  private analyzeStatement(
    stmt: Statement,
    scopes: ScopeManager,
    types: TypeChecker,
    alreadyHoisted = false,
    privateFunctionNames?: Set<string>
  ): void {
    const target = stmt.kind === 'VarAssignmentStatement' ? stmt.name :
      stmt.kind === 'AddToStatement' || stmt.kind === 'CompoundMathStatement' ? stmt.target : undefined;
    if (target && scopes.current.resolveVariable(target)?.constant) {
      throw new LexoraSemanticError('LEX-SEM-002', "Cannot change constant '" + target + "'.", stmt.span);
    }
    switch (stmt.kind) {
      case 'ImportStatement':
        if (!alreadyHoisted) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            "'Import' statements may only appear at the top level of a program or module.",
            stmt.span,
            `Move 'Import ${stmt.alias} from "${stmt.modulePath}"' to the top level of the file.`
          );
        }
        return;

      case 'OutputStatement':
        this.analyzeExpression(stmt.expression, scopes, types);
        return;

      case 'ShortBindingStatement': {
        const resolved = resolveShortBinding(stmt, scopes.current);
        this.analyzeStatement(resolved, scopes, types);
        stmt.resolved = resolved;
        return;
      }

      case 'VarDeclarationStatement': {
        const initType = this.analyzeExpression(stmt.initializer, scopes, types);
        if (stmt.possessiveSegments && stmt.possessiveSegments.length >= 2) {
          for (let p = 0; p < stmt.possessiveSegments.length - 1; p++) {
            const prefixName = stmt.possessiveSegments
              .slice(0, p + 1)
              .map((s) => s.name)
              .join("'s ");
            const existingMod = scopes.current.resolveModule(prefixName);
            if (existingMod) {
              throw new LexoraSemanticError(
                'LEX-SEM-011',
                `Cannot declare variable '${stmt.name}' because '${prefixName}' is an imported module namespace.`,
                stmt.nameSpan,
                `Choose a variable name that does not start with imported module '${prefixName}'.`
              );
            }
            const existing = scopes.current.resolveVariable(prefixName);
            if (existing && (existing.type.kind === 'dictionary' || existing.type.kind === 'unknown')) {
              throw new LexoraSemanticError(
                'LEX-SEM-002',
                `Cannot declare variable '${stmt.name}' because '${prefixName}' is already declared.`,
                stmt.nameSpan,
                `Use 'Set ${stmt.name} to ...' to update or add a property on '${prefixName}'.`
              );
            }
          }
        }
        scopes.current.defineVariable({
          kind: 'variable',
          name: stmt.name,
          type: initType,
          constant: !!stmt.constant,
          span: stmt.nameSpan
        });
        return;
      }

      case 'VarAssignmentStatement': {
        const modAlias = scopes.current.resolveModule(stmt.name);
        if (modAlias) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            `Cannot reassign imported module '${stmt.name}'. Imported module namespaces are read-only.`,
            stmt.nameSpan,
            'Store derived values in a separate variable with Remember/Set.'
          );
        }
        const sym = scopes.current.resolveVariable(stmt.name);
        if (!sym) {
          throw new LexoraSemanticError(
            'LEX-SEM-001',
            `Variable '${stmt.name}' has not been declared yet.`,
            stmt.nameSpan,
            `Declare it first with 'Remember ${stmt.name} as ...'.`
          );
        }
        const valueType = this.analyzeExpression(stmt.value, scopes, types);
        sym.type = types.checkAssignmentCompatibility(stmt.name, sym.type, valueType, stmt.span);
        return;
      }

      case 'PropertyAssignmentStatement': {
        const valueType = this.analyzeExpression(stmt.value, scopes, types);
        const rootName = stmt.segments[0]!.name;
        if (scopes.current.resolveModule(rootName)) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            `Cannot modify imported module '${rootName}'. Imported module namespaces are read-only.`,
            stmt.segments[0]!.span,
            "Imported module exports cannot be reassigned; use module functions or local variables."
          );
        }
        const resolved = this.resolvePossessiveTarget(stmt.segments, scopes, true);
        if (resolved.symbol.constant) {
          throw new LexoraSemanticError('LEX-SEM-002', "Cannot change constant '" + resolved.symbol.name + "'.", stmt.span);
        }
        if (resolved.kind === 'variable') {
          resolved.symbol.type = types.checkAssignmentCompatibility(
            resolved.symbol.name,
            resolved.symbol.type,
            valueType,
            stmt.span
          );
        }
        return;
      }

      case 'AddToStatement': {
        if (scopes.current.resolveModule(stmt.target)) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            `Cannot modify imported module '${stmt.target}'. Imported module namespaces are read-only.`,
            stmt.targetSpan
          );
        }
        const sym = scopes.current.resolveVariable(stmt.target);
        if (!sym) {
          throw new LexoraSemanticError(
            'LEX-SEM-001',
            `Variable '${stmt.target}' has not been declared yet.`,
            stmt.targetSpan,
            `Declare it first with 'Remember ${stmt.target} as ...'.`
          );
        }
        const valType = this.analyzeExpression(stmt.value, scopes, types);
        if (stmt.mode === 'append_only') {
          if (!isUnknown(sym.type) && sym.type.kind !== 'list') {
            throw new LexoraSemanticError(
              'LEX-SEM-008',
              `Cannot append to '${stmt.target}' because it holds ${formatType(sym.type)}, not a list.`,
              stmt.span,
              "Use 'Append ... to ...' with a list variable."
            );
          }
          if (sym.type.kind === 'list') {
            sym.type = makeListType(joinTypes(sym.type.elementType, valType));
          }
          return;
        }

        // `Add X to Y` supports both numbers and lists
        if (isUnknown(sym.type)) {
          return;
        }
        if (sym.type.kind === 'list') {
          sym.type = makeListType(joinTypes(sym.type.elementType, valType));
          return;
        }
        if (isNumericType(sym.type)) {
          if (!isUnknown(valType) && !isNumericType(valType)) {
            throw new LexoraSemanticError(
              'LEX-SEM-008',
              `Cannot add ${formatType(valType)} to numeric variable '${stmt.target}'.`,
              stmt.span,
              'Add an integer or decimal value.'
            );
          }
          if (valType.kind === 'decimal') {
            sym.type = sym.type.kind === 'integer' ? TYPE_NUMBER : TYPE_DECIMAL;
          } else if (valType.kind === 'number' || valType.kind === 'unknown') {
            sym.type = TYPE_NUMBER;
          }
          return;
        }

        throw new LexoraSemanticError(
          'LEX-SEM-008',
          `Cannot add to variable '${stmt.target}' of type ${formatType(sym.type)}.`,
          stmt.span,
          "'Add ... to ...' works on numbers and lists."
        );
      }

      case 'CompoundMathStatement': {
        if (scopes.current.resolveModule(stmt.target)) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            `Cannot modify imported module '${stmt.target}'. Imported module namespaces are read-only.`,
            stmt.targetSpan
          );
        }
        const sym = scopes.current.resolveVariable(stmt.target);
        if (!sym) {
          throw new LexoraSemanticError(
            'LEX-SEM-001',
            `Variable '${stmt.target}' has not been declared yet.`,
            stmt.targetSpan,
            `Declare it first with 'Remember ${stmt.target} as 0'.`
          );
        }
        const opType = this.analyzeExpression(stmt.operand, scopes, types);
        if (!isUnknown(sym.type) && !isNumericType(sym.type)) {
          throw new LexoraSemanticError(
            'LEX-SEM-008',
            `Cannot perform numeric update on '${stmt.target}' of type ${formatType(sym.type)}.`,
            stmt.span,
            'Ensure the target variable holds an integer or decimal.'
          );
        }
        if (!isUnknown(opType) && !isNumericType(opType)) {
          throw new LexoraSemanticError(
            'LEX-SEM-008',
            `Numeric update requires a number operand, not ${formatType(opType)}.`,
            stmt.operand.span,
            'Provide an integer or decimal amount.'
          );
        }
        if (
          stmt.operator === '/' ||
          opType.kind === 'decimal' ||
          opType.kind === 'number' ||
          opType.kind === 'unknown'
        ) {
          sym.type = TYPE_NUMBER;
        }
        return;
      }

      case 'IfStatement': {
        if (stmt.subject) this.analyzeExpression(stmt.subject, scopes, types);
        for (const branch of stmt.branches) {
          const condType = this.analyzeExpression(branch.condition, scopes, types);
          if (!stmt.subject) types.assertBooleanCondition(condType, 'If', branch.condition.span);
          this.analyzeScopedBlock('block', scopes, () => {
            for (const inner of branch.body) {
              this.analyzeStatement(inner, scopes, types, false, privateFunctionNames);
            }
          });
        }
        if (stmt.elseBranch) {
          this.analyzeScopedBlock('block', scopes, () => {
            for (const inner of stmt.elseBranch!) {
              this.analyzeStatement(inner, scopes, types, false, privateFunctionNames);
            }
          });
        }
        return;
      }

      case 'RepeatStatement': {
        const countType = this.analyzeExpression(stmt.count, scopes, types);
        types.assertRepeatCount(countType, stmt.count.span);
        this.analyzeScopedBlock('block', scopes, () => {
          this.analyzeLoopBody(stmt.body, scopes, types, privateFunctionNames);
        });
        return;
      }

      case 'ForEachStatement': {
        const iterType = this.analyzeExpression(stmt.iterable, scopes, types);
        if (stmt.range) {
          types.assertRepeatCount(iterType,stmt.iterable.span);
          for (const expr of [stmt.range.end,stmt.range.step]) {
            if (expr) types.assertRepeatCount(this.analyzeExpression(expr,scopes,types),expr.span);
          }
        }
        const elementType = stmt.range ? TYPE_INTEGER : types.assertListIterable(iterType, stmt.iterable.span);
        this.analyzeScopedBlock('block', scopes, () => {
          scopes.current.defineVariable({
            kind: 'variable',
            name: stmt.itemName,
            type: elementType,
            span: stmt.itemSpan
          });
          this.analyzeLoopBody(stmt.body, scopes, types, privateFunctionNames);
        });
        return;
      }

      case 'WhileStatement':
      case 'UntilStatement': {
        const keyword = stmt.kind === 'WhileStatement' ? 'While' : 'Until';
        const condType = this.analyzeExpression(stmt.condition, scopes, types);
        types.assertBooleanCondition(condType, keyword, stmt.condition.span);
        this.analyzeScopedBlock('block', scopes, () => {
          this.analyzeLoopBody(stmt.body, scopes, types, privateFunctionNames);
        });
        return;
      }

      case 'BreakStatement': {
        if (!scopes.isInsideLoop) {
          const detail = scopes.isInsideFunction
            ? "'Break' cannot cross a function boundary or appear outside a loop."
            : "'Break' can only be used inside a loop.";
          throw new LexoraSemanticError(
            'LEX-SEM-009',
            detail,
            stmt.span,
            "Place 'Break' inside a 'Repeat', 'For each', 'While', or 'Until' loop."
          );
        }
        return;
      }

      case 'ContinueStatement': {
        if (!scopes.isInsideLoop) {
          const detail = scopes.isInsideFunction
            ? "'Continue' cannot cross a function boundary or appear outside a loop."
            : "'Continue' can only be used inside a loop.";
          throw new LexoraSemanticError(
            'LEX-SEM-009',
            detail,
            stmt.span,
            "Place 'Continue' inside a 'Repeat', 'For each', 'While', or 'Until' loop."
          );
        }
        return;
      }

      case 'FunctionDeclaration': {
        const fnSym = alreadyHoisted
          ? scopes.current.resolveFunction(stmt.name)!
          : this.registerFunctionSignature(stmt, scopes);
        if (!alreadyHoisted) {
          privateFunctionNames?.add(fnSym.name);
        }

        // Validate default value expressions in the enclosing lexical scope before entering parameters.
        for (const param of stmt.params) {
          if (param.defaultValue !== undefined) {
            this.analyzeExpression(param.defaultValue, scopes, types);
          }
        }

        this.analyzeScopedBlock('function', scopes, () => {
          for (const param of stmt.params) {
            scopes.current.defineVariable({
              kind: 'variable',
              name: param.name,
              type: TYPE_UNKNOWN,
              span: param.span
            });
          }
          for (const inner of stmt.body) {
            this.analyzeStatement(inner, scopes, types, false, privateFunctionNames);
          }
        });
        // Keep function returnType conservative (`unknown`) unless void; enables safe recursion
        void fnSym;
        return;
      }

      case 'CallStatement':
        this.analyzeCall(
          stmt.callee,
          stmt.calleeSpan,
          stmt.args,
          stmt.span,
          scopes,
          types,
          stmt.moduleAlias,
          stmt.moduleSpan,
          stmt.memberSpan
        );
        return;

      case 'ReturnStatement': {
        if (!scopes.isInsideFunction) {
          throw new LexoraSemanticError(
            'LEX-SEM-007',
            "'Return' can only be used inside a function.",
            stmt.span,
            "Move this 'Return' statement inside a 'Create a function called ...' block."
          );
        }
        if (stmt.value) {
          this.analyzeExpression(stmt.value, scopes, types);
        }
        return;
      }
    }
  }

  private analyzeScopedBlock(
    kind: 'block' | 'function',
    scopes: ScopeManager,
    bodyFn: () => void
  ): void {
    scopes.pushScope(kind);
    try {
      bodyFn();
    } finally {
      scopes.popScope();
    }
  }

  private analyzeLoopBody(
    body: readonly Statement[],
    scopes: ScopeManager,
    types: TypeChecker,
    privateFunctionNames?: Set<string>
  ): void {
    scopes.enterLoop();
    try {
      for (const inner of body) {
        this.analyzeStatement(inner, scopes, types, false, privateFunctionNames);
      }
    } finally {
      scopes.exitLoop();
    }
  }

  private analyzeCall(
    callee: string,
    calleeSpan: SourceSpan,
    args: readonly CallArgument[],
    callSpan: SourceSpan,
    scopes: ScopeManager,
    types: TypeChecker,
    moduleAlias?: string,
    moduleSpan?: SourceSpan,
    memberSpan?: SourceSpan
  ): LexoraType {
    if (moduleAlias !== undefined) {
      return this.analyzeQualifiedCall(
        moduleAlias,
        moduleSpan ?? calleeSpan,
        callee,
        memberSpan ?? calleeSpan,
        args,
        callSpan,
        scopes,
        types
      );
    }

    const fn = scopes.current.resolveFunction(callee);
    const variable=scopes.current.resolveVariable(callee);
    if (!fn && variable) {
      if(variable.type.kind!=='unknown') throw new LexoraSemanticError('LEX-SEM-003',"The value '"+callee+"' is not a function.",calleeSpan);
      for (const arg of args) this.analyzeExpression(arg.value,scopes,types);
      return TYPE_UNKNOWN;
    }
    if (!fn) {
      throw new LexoraSemanticError(
        'LEX-SEM-003',
        `Function '${callee}' is not defined.`,
        calleeSpan,
        `Define it using 'Create a function called ${callee}' before calling it.`
      );
    }

    const paramSpecs: readonly ParameterSpec[] =
      fn.paramSpecs ?? fn.params.map((name) => ({ name, hasDefault: false }));
    const argInputs = args.map((arg) => ({
      name: arg.name,
      nameSpan: arg.nameSpan,
      span: arg.span,
      isAndBinaryExpr: arg.value.kind === 'BinaryExpr' && arg.value.operator === 'and'
    }));

    bindCallArguments(callee, paramSpecs, argInputs, callSpan, {
      mode: 'semantic',
      calleeLabel: 'Function'
    });

    for (const arg of args) {
      this.analyzeExpression(arg.value, scopes, types);
    }

    return fn.returnType;
  }

  private analyzeQualifiedCall(
    moduleAlias: string,
    moduleSpan: SourceSpan,
    memberName: string,
    memberSpan: SourceSpan,
    args: readonly CallArgument[],
    callSpan: SourceSpan,
    scopes: ScopeManager,
    types: TypeChecker
  ): LexoraType {
    const mod = scopes.current.resolveModule(moduleAlias);
    if (!mod) {
      const existingVar = scopes.current.resolveVariable(moduleAlias);
      if (existingVar) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `Cannot call qualified function '${moduleAlias}'s ${memberName}' because '${moduleAlias}' is a ${formatType(existingVar.type)} variable, not an imported module.`,
          moduleSpan,
          `Import a module as '${moduleAlias}' with 'Import ${moduleAlias} from "...lex"'.`
        );
      }
      throw new LexoraSemanticError(
        'LEX-SEM-011',
        `Unknown module '${moduleAlias}' in qualified function call.`,
        moduleSpan,
        `Import the module first with 'Import ${moduleAlias} from "<path>.lex"'.`
      );
    }

    const exportedFn = mod.exportedFunctions.get(memberName);
    if (!exportedFn) {
      if (mod.privateVariableNames.has(memberName)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `'${memberName}' is a module-local variable in module '${moduleAlias}' and is not exported as a function.`,
          memberSpan,
          `Expose values from '${moduleAlias}' through a top-level exported function.`
        );
      }
      if (mod.privateFunctionNames.has(memberName)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `Function '${memberName}' is declared inside a local block in module '${moduleAlias}' and is not exported.`,
          memberSpan,
          `Declare '${memberName}' at the top level of module '${moduleAlias}' to export it.`
        );
      }
      if (mod.privateImportAliases.has(memberName)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `'${memberName}' is an internal import of module '${moduleAlias}' and is not re-exported.`,
          memberSpan,
          `Import '${memberName}' directly in this file if needed.`
        );
      }
      const available = Array.from(mod.exportedFunctions.keys());
      const hint =
        available.length > 0
          ? `Exported functions in '${moduleAlias}': ${available.join(', ')}.`
          : `Module '${moduleAlias}' defines no exported top-level functions.`;
      throw new LexoraSemanticError(
        'LEX-SEM-011',
        `Module '${moduleAlias}' has no exported function '${memberName}'.`,
        memberSpan,
        hint
      );
    }

    const argInputs = args.map((arg) => ({
      name: arg.name,
      nameSpan: arg.nameSpan,
      span: arg.span,
      isAndBinaryExpr: arg.value.kind === 'BinaryExpr' && arg.value.operator === 'and'
    }));

    bindCallArguments(`${moduleAlias}'s ${memberName}`, exportedFn.paramSpecs, argInputs, callSpan, {
      mode: 'semantic',
      calleeLabel: 'Function'
    });

    for (const arg of args) {
      this.analyzeExpression(arg.value, scopes, types);
    }

    return exportedFn.returnType;
  }

  private analyzeExpression(
    expr: Expression,
    scopes: ScopeManager,
    types: TypeChecker
  ): LexoraType {
    switch (expr.kind) {
      case 'StringLiteral':
        return TYPE_STRING;
      case 'InterpolatedStringExpr': {
        for (const part of expr.parts) {
          if (part.kind === 'expr') {
            this.analyzeExpression(part.expression, scopes, types);
          }
        }
        return TYPE_STRING;
      }
      case 'IntegerLiteral':
        return TYPE_INTEGER;
      case 'DecimalLiteral':
        return TYPE_DECIMAL;
      case 'BooleanLiteral':
        return TYPE_BOOLEAN;
      case 'NothingLiteral':
        return TYPE_NOTHING;

      case 'ListLiteral': {
        if (expr.elements.length === 0) {
          return makeListType(TYPE_UNKNOWN);
        }
        let elemType = this.analyzeExpression(expr.elements[0]!, scopes, types);
        for (let i = 1; i < expr.elements.length; i++) {
          const nextType = this.analyzeExpression(expr.elements[i]!, scopes, types);
          elemType = joinTypes(elemType, nextType);
        }
        return makeListType(elemType);
      }

      case 'DictionaryLiteral': {
        for (const entry of expr.entries) {
          this.analyzeExpression(entry.value, scopes, types);
        }
        return TYPE_DICTIONARY;
      }

      case 'UnquotedValueExpr': {
        const resolved = resolveUnquotedValue(expr, scopes.current);
        const type = this.analyzeExpression(resolved, scopes, types);
        expr.resolved = resolved;
        return type;
      }

      case 'FunctionRef': {
        const fn=scopes.current.resolveFunction(expr.name);
        if (!fn || fn.isBuiltin) throw new LexoraSemanticError('LEX-SEM-003',"No user function named '"+expr.name+"'.",expr.span);
        return TYPE_UNKNOWN;
      }
      case 'Lambda': {
        this.analyzeScopedBlock('function',scopes,()=>{
          for(const p of expr.params) scopes.current.defineVariable({kind:'variable',name:p.name,span:p.span,type:TYPE_UNKNOWN});
          this.analyzeExpression(expr.result,scopes,types);
        });
        return TYPE_UNKNOWN;
      }
      case 'IdentifierExpr': {
        const mod = scopes.current.resolveModule(expr.name);
        if (mod) {
          throw new LexoraSemanticError(
            'LEX-SEM-011',
            `Module '${expr.name}' is an imported namespace and cannot be used directly as a value.`,
            expr.span,
            `Call an exported function using 'Run ${expr.name}\'s <function>' or 'run ${expr.name}\'s <function>'.`
          );
        }
        const sym = scopes.current.resolveVariable(expr.name);
        if (!sym) {
          throw new LexoraSemanticError(
            'LEX-SEM-001',
            `Variable '${expr.name}' is not defined.`,
            expr.span,
            `Declare it first with 'Remember ${expr.name} as ...'.`
          );
        }
        return sym.type;
      }

      case 'PropertyAccessExpr': {
        const mod = scopes.current.resolveModule(expr.segments[0]!.name);
        if (mod) {
          return this.rejectInvalidModulePropertyAccess(mod, expr.segments);
        }
        const resolved = this.resolvePossessiveTarget(expr.segments, scopes, false);
        return resolved.kind === 'variable' ? resolved.symbol.type : TYPE_UNKNOWN;
      }

      case 'UnaryExpr': {
        const opType = this.analyzeExpression(expr.operand, scopes, types);
        return types.checkUnary(expr.operator, opType, expr.span);
      }

      case 'BinaryExpr': {
        const left = this.analyzeExpression(expr.left, scopes, types);
        const right = this.analyzeExpression(expr.right, scopes, types);
        return types.checkBinary(expr.operator, left, right, expr.span);
      }

      case 'CastExpr': {
        const inner = this.analyzeExpression(expr.expression, scopes, types);
        return types.checkCast(inner, expr.targetType, expr.span);
      }

      case 'ListAccessExpr': {
        const listType = this.analyzeExpression(expr.list, scopes, types);
        const indexType = expr.index
          ? this.analyzeExpression(expr.index, scopes, types)
          : undefined;
        return types.assertListAccess(listType, indexType, expr.span);
      }

      case 'LengthExpr': {
        const targetType = this.analyzeExpression(expr.target, scopes, types);
        return types.assertLengthTarget(targetType, expr.span);
      }

      case 'KeysExpr': {
        const targetType = this.analyzeExpression(expr.target, scopes, types);
        return types.assertKeysTarget(targetType, expr.span);
      }

      case 'CallExpr':
        return this.analyzeCall(
          expr.callee,
          expr.calleeSpan,
          expr.args,
          expr.span,
          scopes,
          types,
          expr.moduleAlias,
          expr.moduleSpan,
          expr.memberSpan
        );
    }
  }

  private rejectInvalidModulePropertyAccess(
    mod: ModuleSymbol,
    segments: readonly PossessiveSegment[]
  ): never {
    const member = segments[1]!;
    if (segments.length === 2) {
      if (mod.exportedFunctions.has(member.name)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `'${mod.alias}'s ${member.name}' is an exported function, not a value.`,
          member.span,
          `Call it using 'run ${mod.alias}'s ${member.name}' or 'Run ${mod.alias}'s ${member.name}'.`
        );
      }
      if (mod.privateVariableNames.has(member.name)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `'${member.name}' is a module-local variable in module '${mod.alias}' and is not exported.`,
          member.span,
          `Expose its value through a top-level exported function in module '${mod.alias}'.`
        );
      }
      if (mod.privateFunctionNames.has(member.name)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `Function '${member.name}' is declared inside a local block in module '${mod.alias}' and is not exported.`,
          member.span,
          `Declare '${member.name}' at top level to export it from module '${mod.alias}'.`
        );
      }
      if (mod.privateImportAliases.has(member.name)) {
        throw new LexoraSemanticError(
          'LEX-SEM-011',
          `'${member.name}' is an internal import of module '${mod.alias}' and is not re-exported.`,
          member.span,
          `Import '${member.name}' directly in this file if needed.`
        );
      }
    }
    const targetPath = segments.slice(1).map((s) => s.name).join("'s ");
    throw new LexoraSemanticError(
      'LEX-SEM-011',
      `Module '${mod.alias}' does not export '${targetPath}'.`,
      member.span,
      `Lexora modules export top-level functions; call them via 'run ${mod.alias}'s <function>'.`
    );
  }

  private resolvePossessiveTarget(
    segments: readonly PossessiveSegment[],
    scopes: ScopeManager,
    forAssignment: boolean
  ):
    | { readonly kind: 'variable'; readonly symbol: VariableSymbol }
    | { readonly kind: 'property'; readonly symbol: VariableSymbol } {
    const candidates: Array<{
      readonly index: number;
      readonly name: string;
      readonly symbol: VariableSymbol;
      readonly distance: number;
    }> = [];

    for (let p = 0; p < segments.length; p++) {
      const prefixName = segments
        .slice(0, p + 1)
        .map((s) => s.name)
        .join("'s ");
      const found = scopes.current.resolveVariableWithDistance(prefixName);
      if (found) {
        candidates.push({
          index: p,
          name: prefixName,
          symbol: found.symbol,
          distance: found.distance
        });
      }
    }

    const fullName = segments.map((s) => s.name).join("'s ");
    if (candidates.length === 0) {
      throw new LexoraSemanticError(
        'LEX-SEM-001',
        forAssignment
          ? `Variable '${segments[0]!.name}' (or '${fullName}') has not been declared yet.`
          : `Variable '${fullName}' is not defined.`,
        segments[0]!.span,
        `Declare '${segments[0]!.name}' first with 'Remember ${segments[0]!.name} as ...'.`
      );
    }

    for (const candidate of candidates) {
      if (candidate.index === segments.length - 1) {
        return { kind: 'variable', symbol: candidate.symbol };
      }
      const isDictOrDynamic =
        candidate.symbol.type.kind === 'dictionary' || candidate.symbol.type.kind === 'unknown';
      if (isDictOrDynamic) {
        return { kind: 'property', symbol: candidate.symbol };
      }
      const hasCloserOrSameLongerMatch = candidates.some(
        (other) => other.index > candidate.index && other.distance <= candidate.distance
      );
      if (hasCloserOrSameLongerMatch) {
        continue;
      }
      const nextProp = segments[candidate.index + 1]!;
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        `Cannot ${forAssignment ? 'set' : 'access'} property '${nextProp.name}' on '${candidate.name}' because its type is ${formatType(candidate.symbol.type)}, not dictionary.`,
        nextProp.span,
        `Property access with ''s' requires '${candidate.name}' to hold a dictionary.`
      );
    }

    throw new LexoraSemanticError(
      'LEX-SEM-001',
      `Variable '${fullName}' is not defined.`,
      segments[0]!.span
    );
  }
}
