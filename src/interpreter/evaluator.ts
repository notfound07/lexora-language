import type { Expression, PossessiveSegment } from '../ast/nodes.js';
import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { resolveUnquotedValue } from '../core/variable-binding.js';
import type { Environment } from '../runtime/environment.js';
import {
  castValue,
  cloneValue,
  describeRuntimeType,
  formatValue,
  isNumericValue,
  makeBoolean,
  makeDecimal,
  makeDictionary,
  makeInteger,
  makeList,
  makeString,
  NOTHING_VALUE,
  valuesEqual,
  type RuntimeValue
} from '../runtime/values.js';

export type ResolvedPossessiveBinding =
  | { readonly kind: 'variable'; readonly name: string; readonly value: RuntimeValue }
  | {
      readonly kind: 'property';
      readonly baseName: string;
      readonly baseValue: RuntimeValue;
      readonly properties: readonly PossessiveSegment[];
    };

/**
 * Resolves a possessive chain (`base's prop1's prop2`) deterministically against a lexical
 * runtime Environment: prefers dictionary bases, otherwise falls back to multi-word identifiers
 * with possessive text when no dictionary prefix applies in the same or closer scope.
 */
export function resolvePossessiveBinding(
  segments: readonly PossessiveSegment[],
  env: Environment
): ResolvedPossessiveBinding {
  const candidates: Array<{
    readonly index: number;
    readonly name: string;
    readonly value: RuntimeValue;
    readonly distance: number;
  }> = [];

  for (let p = 0; p < segments.length; p++) {
    const prefixName = segments
      .slice(0, p + 1)
      .map((s) => s.name)
      .join("'s ");
    const found = env.resolveVariableWithDistance(prefixName);
    if (found) {
      candidates.push({
        index: p,
        name: prefixName,
        value: found.value,
        distance: found.distance
      });
    }
  }

  const fullName = segments.map((s) => s.name).join("'s ");
  if (candidates.length === 0) {
    const rootMod = env.resolveModule(segments[0]!.name);
    if (rootMod) {
      throw new LexoraRuntimeError(
        'LEX-RUN-009',
        `Module '${rootMod.alias}' does not expose variable property '${segments.slice(1).map((s) => s.name).join("'s ")}'; call exported functions with 'Run ${rootMod.alias}\'s <function>'.`,
        segments[0]!.span
      );
    }
    throw new LexoraRuntimeError(
      'LEX-RUN-008',
      `Variable '${fullName}' is not defined at runtime.`,
      segments[0]!.span,
      `Declare '${segments[0]!.name}' with 'Remember ${segments[0]!.name} as ...'.`
    );
  }

  for (const candidate of candidates) {
    if (candidate.index === segments.length - 1) {
      return {
        kind: 'variable',
        name: candidate.name,
        value: candidate.value
      };
    }
    if (candidate.value.kind === 'dictionary') {
      return {
        kind: 'property',
        baseName: candidate.name,
        baseValue: candidate.value,
        properties: segments.slice(candidate.index + 1)
      };
    }
    const hasCloserOrSameLongerMatch = candidates.some(
      (other) => other.index > candidate.index && other.distance <= candidate.distance
    );
    if (hasCloserOrSameLongerMatch) {
      continue;
    }
    return {
      kind: 'property',
      baseName: candidate.name,
      baseValue: candidate.value,
      properties: segments.slice(candidate.index + 1)
    };
  }

  throw new LexoraRuntimeError(
    'LEX-RUN-008',
    `Variable '${fullName}' is not defined at runtime.`,
    segments[0]!.span
  );
}

export interface EvaluatedCallArgument {
  readonly name?: string | undefined;
  readonly nameSpan?: SourceSpan | undefined;
  readonly value: RuntimeValue;
  readonly span: SourceSpan;
}

export type FunctionCaller = (
  callee: string,
  calleeSpan: SourceSpan,
  args: readonly EvaluatedCallArgument[],
  callSpan: SourceSpan,
  env: Environment,
  moduleAlias?: string,
  moduleSpan?: SourceSpan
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

      case 'InterpolatedStringExpr': {
        let output = '';
        for (const part of expr.parts) {
          if (part.kind === 'text') {
            output += part.value;
          } else {
            const val = this.evaluate(part.expression, env);
            output += formatValue(val);
          }
        }
        return makeString(output);
      }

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

      case 'DictionaryLiteral': {
        const pairs: Array<readonly [string, RuntimeValue]> = expr.entries.map((entry) => [
          entry.key,
          this.evaluate(entry.value, env)
        ]);
        return makeDictionary(pairs);
      }

      case 'UnquotedValueExpr':
        return this.evaluate(expr.resolved ?? resolveUnquotedValue(expr, env), env);

      case 'Lambda':
        return {kind:'function',name:'anonymous',params:expr.params.map(p=>p.name),paramDefinitions:expr.params,
          closure:env,body:[{kind:'ReturnStatement',value:expr.result,span:expr.result.span}]};
      case 'FunctionRef': {
        const fn=env.resolveFunction(expr.name);
        if (!fn) throw new LexoraRuntimeError('LEX-RUN-008','Unknown function '+expr.name,expr.span);
        return fn;
      }
      case 'IdentifierExpr':
        return cloneValue(env.getVariable(expr.name, expr.span));

      case 'PropertyAccessExpr':
        return this.evaluatePropertyAccess(expr.segments, env);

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
        if (target.kind === 'dictionary') return makeInteger(target.entries.size);
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Cannot get length of ${describeRuntimeType(target)}.`,
          expr.span,
          "'the length of ...' works on lists, dictionaries, and text."
        );
      }

      case 'KeysExpr': {
        const target = this.evaluate(expr.target, env);
        if (target.kind !== 'dictionary') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `Cannot get keys of ${describeRuntimeType(target)}. Expected a dictionary.`,
            expr.span,
            "'the keys of ...' works only on dictionaries."
          );
        }
        return makeList(Array.from(target.entries.keys()).map(makeString));
      }

      case 'CallExpr': {
        const argValues: EvaluatedCallArgument[] = expr.args.map((arg) => ({
          name: arg.name,
          nameSpan: arg.nameSpan,
          value: this.evaluate(arg.value, env),
          span: arg.span
        }));
        return this.invokeFunction(
          expr.callee,
          expr.calleeSpan,
          argValues,
          expr.span,
          env,
          expr.moduleAlias,
          expr.moduleSpan
        );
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
      | 'has_key'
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

      case 'has_key': {
        if (left.kind !== 'dictionary') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `'has key' requires a dictionary on the left side, got ${describeRuntimeType(left)}.`,
            leftExpr.span
          );
        }
        if (right.kind !== 'string') {
          throw new LexoraRuntimeError(
            'LEX-RUN-002',
            `'has key' requires text as the key name, got ${describeRuntimeType(right)}.`,
            rightExpr.span
          );
        }
        return makeBoolean(left.entries.has(right.value));
      }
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

  private evaluatePropertyAccess(
    segments: readonly PossessiveSegment[],
    env: Environment
  ): RuntimeValue {
    const resolved = resolvePossessiveBinding(segments, env);
    if (resolved.kind === 'variable') {
      return cloneValue(resolved.value);
    }

    let current: RuntimeValue = resolved.baseValue;
    let currentLabel = resolved.baseName;
    for (const seg of resolved.properties) {
      if (current.kind !== 'dictionary') {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Cannot access property '${seg.name}' on '${currentLabel}' (${describeRuntimeType(current)}). Expected a dictionary.`,
          seg.span,
          `Ensure '${currentLabel}' holds a dictionary before reading '${seg.name}'.`
        );
      }
      if (!current.entries.has(seg.name)) {
        throw new LexoraRuntimeError(
          'LEX-RUN-009',
          `Dictionary '${currentLabel}' has no key '${seg.name}'.`,
          seg.span,
          `Check the property spelling or initialize '${currentLabel}\'s ${seg.name}' with 'Set' first.`
        );
      }
      current = current.entries.get(seg.name)!;
      currentLabel = `${currentLabel}'s ${seg.name}`;
    }

    return cloneValue(current);
  }
}
