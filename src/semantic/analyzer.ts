import type {
  Expression,
  FunctionDeclaration,
  Program,
  Statement
} from '../ast/nodes.js';
import { LexoraSemanticError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import {
  ScopeManager,
  TYPE_BOOLEAN,
  TYPE_DECIMAL,
  TYPE_INTEGER,
  TYPE_NOTHING,
  TYPE_NUMBER,
  TYPE_STRING,
  TYPE_UNKNOWN,
  formatType,
  makeListType,
  type FunctionSymbol,
  type LexoraType
} from './scopes.js';
import { TypeChecker, isNumericType, isUnknown, joinTypes } from './type-checker.js';

export interface BuiltinSignature {
  readonly name: string;
  readonly params: readonly string[];
  readonly returnType: LexoraType;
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

  public analyze(program: Program): void {
    const scopes = new ScopeManager();
    const types = new TypeChecker();

    for (const builtin of this.builtins) {
      scopes.globalScope.defineFunction({
        kind: 'function',
        name: builtin.name,
        params: builtin.params,
        returnType: builtin.returnType,
        span: undefined,
        isBuiltin: true
      });
    }

    // Pass 1: hoist top-level function declarations for forward/mutual recursion
    for (const stmt of program.statements) {
      if (stmt.kind === 'FunctionDeclaration') {
        this.registerFunctionSignature(stmt, scopes);
      }
    }

    // Pass 2: analyze statements and function bodies
    for (const stmt of program.statements) {
      this.analyzeStatement(stmt, scopes, types, stmt.kind === 'FunctionDeclaration');
    }
  }

  private registerFunctionSignature(stmt: FunctionDeclaration, scopes: ScopeManager): FunctionSymbol {
    const seenParams = new Set<string>();
    const paramNames: string[] = [];

    for (const param of stmt.params) {
      if (seenParams.has(param.name)) {
        throw new LexoraSemanticError(
          'LEX-SEM-006',
          `Duplicate parameter name '${param.name}' in function '${stmt.name}'.`,
          param.span,
          'Rename one of the parameters so every parameter name is unique.'
        );
      }
      seenParams.add(param.name);
      paramNames.push(param.name);
    }

    const fnSymbol: FunctionSymbol = {
      kind: 'function',
      name: stmt.name,
      params: paramNames,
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
    alreadyHoisted = false
  ): void {
    switch (stmt.kind) {
      case 'OutputStatement':
        this.analyzeExpression(stmt.expression, scopes, types);
        return;

      case 'VarDeclarationStatement': {
        const initType = this.analyzeExpression(stmt.initializer, scopes, types);
        scopes.current.defineVariable({
          kind: 'variable',
          name: stmt.name,
          type: initType,
          span: stmt.nameSpan
        });
        return;
      }

      case 'VarAssignmentStatement': {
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

      case 'AddToStatement': {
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
        for (const branch of stmt.branches) {
          const condType = this.analyzeExpression(branch.condition, scopes, types);
          types.assertBooleanCondition(condType, 'If', branch.condition.span);
          scopes.pushScope('block');
          for (const inner of branch.body) {
            this.analyzeStatement(inner, scopes, types);
          }
          scopes.popScope();
        }
        if (stmt.elseBranch) {
          scopes.pushScope('block');
          for (const inner of stmt.elseBranch) {
            this.analyzeStatement(inner, scopes, types);
          }
          scopes.popScope();
        }
        return;
      }

      case 'RepeatStatement': {
        const countType = this.analyzeExpression(stmt.count, scopes, types);
        types.assertRepeatCount(countType, stmt.count.span);
        scopes.pushScope('block');
        for (const inner of stmt.body) {
          this.analyzeStatement(inner, scopes, types);
        }
        scopes.popScope();
        return;
      }

      case 'ForEachStatement': {
        const iterType = this.analyzeExpression(stmt.iterable, scopes, types);
        const elementType = types.assertListIterable(iterType, stmt.iterable.span);
        scopes.pushScope('block');
        scopes.current.defineVariable({
          kind: 'variable',
          name: stmt.itemName,
          type: elementType,
          span: stmt.itemSpan
        });
        for (const inner of stmt.body) {
          this.analyzeStatement(inner, scopes, types);
        }
        scopes.popScope();
        return;
      }

      case 'FunctionDeclaration': {
        const fnSym = alreadyHoisted
          ? scopes.current.resolveFunction(stmt.name)!
          : this.registerFunctionSignature(stmt, scopes);

        scopes.pushScope('function');
        for (const param of stmt.params) {
          scopes.current.defineVariable({
            kind: 'variable',
            name: param.name,
            type: TYPE_UNKNOWN,
            span: param.span
          });
        }
        for (const inner of stmt.body) {
          this.analyzeStatement(inner, scopes, types);
        }
        scopes.popScope();
        // Keep function returnType conservative (`unknown`) unless void; enables safe recursion
        void fnSym;
        return;
      }

      case 'CallStatement':
        this.analyzeCall(stmt.callee, stmt.calleeSpan, stmt.args, stmt.span, scopes, types);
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

  private analyzeCall(
    callee: string,
    calleeSpan: SourceSpan,
    args: readonly Expression[],
    callSpan: SourceSpan,
    scopes: ScopeManager,
    types: TypeChecker
  ): LexoraType {
    const fn = scopes.current.resolveFunction(callee);
    if (!fn) {
      throw new LexoraSemanticError(
        'LEX-SEM-003',
        `Function '${callee}' is not defined.`,
        calleeSpan,
        `Define it using 'Create a function called ${callee}' before calling it.`
      );
    }

    if (args.length !== fn.params.length) {
      let suggestion = `Pass ${fn.params.length} argument(s) to '${callee}'.`;
      if (
        args.length === 1 &&
        args[0]!.kind === 'BinaryExpr' &&
        args[0]!.operator === 'and' &&
        fn.params.length >= 2
      ) {
        suggestion = `Separate multiple arguments with commas instead of 'and' (for example: 'Run ${callee} with arg1, arg2').`;
      }
      throw new LexoraSemanticError(
        'LEX-SEM-005',
        `Function '${callee}' expects ${fn.params.length} argument(s), but got ${args.length}.`,
        callSpan,
        suggestion
      );
    }

    for (const arg of args) {
      this.analyzeExpression(arg, scopes, types);
    }

    return fn.returnType;
  }

  private analyzeExpression(
    expr: Expression,
    scopes: ScopeManager,
    types: TypeChecker
  ): LexoraType {
    switch (expr.kind) {
      case 'StringLiteral':
        return TYPE_STRING;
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

      case 'IdentifierExpr': {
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

      case 'CallExpr':
        return this.analyzeCall(
          expr.callee,
          expr.calleeSpan,
          expr.args,
          expr.span,
          scopes,
          types
        );
    }
  }
}
