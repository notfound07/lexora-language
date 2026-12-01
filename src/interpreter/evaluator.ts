import type { Expression } from '../ast/nodes.js';
import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import type { Environment } from '../runtime/environment.js';
import {
  castValue,
  cloneValue,
  describeRuntimeType,
  formatValue,
  isNumericValue,
  makeBoolean,
  makeDecimal,
  makeInteger,
  makeList,
  makeString,
  NOTHING_VALUE,
  valuesEqual,
  type RuntimeValue
} from '../runtime/values.js';

export type FunctionCaller = (
  callee: string,
  calleeSpan: SourceSpan,
  args: readonly RuntimeValue[],
  callSpan: SourceSpan,
  env: Environment
) => RuntimeValue;

/**
 * Pure AST expression evaluator operating over lexical Environments and RuntimeValues.
 */
export class Evaluator {
  constructor(private readonly invokeFunction: FunctionCaller) {}

  public evaluate(expr: Expression, env: Environment): RuntimeValue {
    switch (expr.kind) {
      case 'StringLiteral':
        return makeString(expr.value);

      case 'IntegerLiteral':
        return makeInteger(expr.value);

      case 'DecimalLiteral':
        return makeDecimal(expr.value);

      case 'BooleanLiteral':
        return makeBoolean(expr.value);

      case 'NothingLiteral':
        return NOTHING_VALUE;

      case 'ListLiteral':
        return makeList(expr.elements.map((el) => this.evaluate(el, env)));

      case 'IdentifierExpr':
        return cloneValue(env.getVariable(expr.name, expr.span));

      case 'UnaryExpr': {
        const operand = this.evaluate(expr.operand, env);
        if (expr.operator === '-') {
          if (!isNumericValue(operand)) {
            throw new LexoraRuntimeError(
              'LEX-RUN-002',
              `Cannot negate ${describeRuntimeType(operand)}.`,
              expr.span
            );
          }
          return operand.kind === 'integer'
            ? makeInteger(-operand.value)
            : makeDecimal(-operand.value);
        }

        if (operand.kind !== 'boolean') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `'not' requires a boolean, got ${describeRuntimeType(operand)}.`,
            expr.span
          );
        }
        return makeBoolean(!operand.value);
      }

      case 'BinaryExpr':
        return this.evaluateBinary(expr.operator, expr.left, expr.right, expr.span, env);

      case 'CastExpr': {
        const val = this.evaluate(expr.expression, env);
        return castValue(val, expr.targetType, expr.span);
      }

      case 'ListAccessExpr':
        return this.evaluateListAccess(expr, env);

      case 'LengthExpr': {
        const target = this.evaluate(expr.target, env);
        if (target.kind === 'list') return makeInteger(target.elements.length);
        if (target.kind === 'string') return makeInteger(target.value.length);
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Cannot get length of ${describeRuntimeType(target)}.`,
          expr.span,
          "'the length of ...' works on lists and text."
        );
      }

      case 'CallExpr': {
        const argValues = expr.args.map((arg) => this.evaluate(arg, env));
        return this.invokeFunction(expr.callee, expr.calleeSpan, argValues, expr.span, env);
      }
    }
  }

  private evaluateBinary(
    operator:
      | '+'
      | '-'
      | '*'
      | '/'
      | '%'
      | 'concat'
      | '=='
      | '!='
      | '>'
      | '<'
      | '>='
      | '<='
      | 'contains'
      | 'and'
      | 'or',
    leftExpr: Expression,
    rightExpr: Expression,
    span: SourceSpan,
    env: Environment
  ): RuntimeValue {
    // Short-circuit logical operators
    if (operator === 'and') {
      const left = this.evaluate(leftExpr, env);
      if (left.kind !== 'boolean') {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `'and' requires boolean operands, got ${describeRuntimeType(left)}.`,
          leftExpr.span
        );
      }
      if (!left.value) return makeBoolean(false);
      const right = this.evaluate(rightExpr, env);
      if (right.kind !== 'boolean') {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `'and' requires boolean operands, got ${describeRuntimeType(right)}.`,
          rightExpr.span
        );
      }
      return makeBoolean(right.value);
    }

    if (operator === 'or') {
      const left = this.evaluate(leftExpr, env);
      if (left.kind !== 'boolean') {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `'or' requires boolean operands, got ${describeRuntimeType(left)}.`,
          leftExpr.span
        );
      }
      if (left.value) return makeBoolean(true);
      const right = this.evaluate(rightExpr, env);
      if (right.kind !== 'boolean') {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `'or' requires boolean operands, got ${describeRuntimeType(right)}.`,
          rightExpr.span
        );
      }
      return makeBoolean(right.value);
    }

    const left = this.evaluate(leftExpr, env);
    const right = this.evaluate(rightExpr, env);

    switch (operator) {
      case '+':
        if (left.kind === 'string' && right.kind === 'string') {
          return makeString(left.value + right.value);
        }
        if (isNumericValue(left) && isNumericValue(right)) {
          const sum = left.value + right.value;
          this.assertFinite(sum, span);
          return left.kind === 'integer' && right.kind === 'integer'
            ? makeInteger(sum)
            : makeDecimal(sum);
        }
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Cannot apply '+' to ${describeRuntimeType(left)} and ${describeRuntimeType(right)}.`,
          span,
          "Use 'joined with' to concatenate text with other values."
        );

      case '-':
      case '*':
      case '/':
      case '%':
        return this.evaluateNumericBinary(operator, left, right, span);

      case 'concat':
        return makeString(formatValue(left) + formatValue(right));

      case '==':
        return makeBoolean(valuesEqual(left, right));

      case '!=':
        return makeBoolean(!valuesEqual(left, right));

      case '>':
      case '<':
      case '>=':
      case '<=': {
        if (!isNumericValue(left) || !isNumericValue(right)) {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `Cannot compare ${describeRuntimeType(left)} and ${describeRuntimeType(right)} with '${operator}'.`,
            span
          );
        }
        if (operator === '>') return makeBoolean(left.value > right.value);
        if (operator === '<') return makeBoolean(left.value < right.value);
        if (operator === '>=') return makeBoolean(left.value >= right.value);
        return makeBoolean(left.value <= right.value);
      }

      case 'contains':
        if (left.kind === 'list') {
          return makeBoolean(left.elements.some((el) => valuesEqual(el, right)));
        }
        if (left.kind === 'string') {
          if (right.kind !== 'string') {
            throw new LexoraRuntimeError(
              'LEX-RUN-002',
              `Cannot check if text contains ${describeRuntimeType(right)}.`,
              span
            );
          }
          return makeBoolean(left.value.includes(right.value));
        }
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `'contains' requires a list or text on the left side, got ${describeRuntimeType(left)}.`,
          span
        );
    }
  }

  private evaluateNumericBinary(
    op: '-' | '*' | '/' | '%',
    left: RuntimeValue,
    right: RuntimeValue,
    span: SourceSpan
  ): RuntimeValue {
    if (!isNumericValue(left) || !isNumericValue(right)) {
      throw new LexoraRuntimeError(
        'LEX-RUN-002',
        `Operator '${op}' requires numbers, got ${describeRuntimeType(left)} and ${describeRuntimeType(right)}.`,
        span
      );
    }

    if ((op === '/' || op === '%') && right.value === 0) {
      throw new LexoraRuntimeError(
        'LEX-RUN-001',
        op === '/' ? 'Division by zero is not allowed.' : 'Modulo by zero is not allowed.',
        span,
        'Ensure the divisor is not 0 before dividing.'
      );
    }

    let result: number;
    switch (op) {
      case '-':
        result = left.value - right.value;
        break;
      case '*':
        result = left.value * right.value;
        break;
      case '/':
        result = left.value / right.value;
        this.assertFinite(result, span);
        return Number.isInteger(result) ? makeInteger(result) : makeDecimal(result);
      case '%':
        result = left.value % right.value;
        break;
    }

    this.assertFinite(result, span);
    return left.kind === 'integer' && right.kind === 'integer'
      ? makeInteger(result)
      : makeDecimal(result);
  }

  private assertFinite(n: number, span: SourceSpan): void {
    if (!Number.isFinite(n)) {
      throw new LexoraRuntimeError('LEX-RUN-001', 'Arithmetic overflow or non-finite result.', span);
    }
  }

  private evaluateListAccess(
    expr: Extract<Expression, { kind: 'ListAccessExpr' }>,
    env: Environment
  ): RuntimeValue {
    const listVal = this.evaluate(expr.list, env);
    if (listVal.kind !== 'list') {
      throw new LexoraRuntimeError(
        'LEX-RUN-002',
        `Cannot access list item on ${describeRuntimeType(listVal)}.`,
        expr.list.span
      );
    }

    if (listVal.elements.length === 0) {
      throw new LexoraRuntimeError(
        'LEX-RUN-004',
        'Cannot retrieve an item from an empty list.',
        expr.span,
        'Check that the length of the list is greater than 0 before accessing items.'
      );
    }

    if (expr.mode === 'first') {
      return cloneValue(listVal.elements[0]!);
    }
    if (expr.mode === 'last') {
      return cloneValue(listVal.elements[listVal.elements.length - 1]!);
    }

    const idxVal = this.evaluate(expr.index!, env);
    if (idxVal.kind !== 'integer') {
      throw new LexoraRuntimeError(
        'LEX-RUN-002',
        `List item index must be an integer, got ${describeRuntimeType(idxVal)}.`,
        expr.index!.span
      );
    }

    const index = idxVal.value;
    if (index === 0) {
      throw new LexoraRuntimeError(
        'LEX-RUN-004',
        'List index 0 is out of bounds.',
        expr.index!.span,
        "List item numbers in Lexora start at 1 (use 'item 1 of ...' for the first item)."
      );
    }
    if (index < 1 || index > listVal.elements.length) {
      throw new LexoraRuntimeError(
        'LEX-RUN-004',
        `List index ${index} is out of bounds for list of length ${listVal.elements.length}.`,
        expr.index!.span,
        `Valid item numbers for this list are 1 through ${listVal.elements.length}.`
      );
    }

    return cloneValue(listVal.elements[index - 1]!);
  }
}
