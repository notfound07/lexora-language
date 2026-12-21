import type { BinaryOperator, CastTargetType } from '../ast/nodes.js';
import { LexoraSemanticError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import {
  TYPE_BOOLEAN,
  TYPE_DECIMAL,
  TYPE_INTEGER,
  TYPE_NUMBER,
  TYPE_STRING,
  TYPE_UNKNOWN,
  formatType,
  makeListType,
  type LexoraType
} from './scopes.js';

export function isNumericType(t: LexoraType): boolean {
  return t.kind === 'integer' || t.kind === 'decimal' || t.kind === 'number';
}

export function isUnknown(t: LexoraType): boolean {
  return t.kind === 'unknown';
}

export function joinTypes(a: LexoraType, b: LexoraType): LexoraType {
  if (a.kind === 'unknown' || b.kind === 'unknown') return TYPE_UNKNOWN;
  if (a.kind === b.kind) {
    if (a.kind === 'list' && b.kind === 'list') {
      return makeListType(joinTypes(a.elementType, b.elementType));
    }
    return a;
  }
  if (isNumericType(a) && isNumericType(b)) return TYPE_NUMBER;
  return TYPE_UNKNOWN;
}

/**
 * Performs static type inference and compatibility checking for expressions and statements.
 */
export class TypeChecker {
  public checkAssignmentCompatibility(
    varName: string,
    existingType: LexoraType,
    newType: LexoraType,
    span: SourceSpan
  ): LexoraType {
    if (isUnknown(existingType) || isUnknown(newType)) {
      return TYPE_UNKNOWN;
    }
    // Variables initialized as `nothing` can later receive any concrete value
    if (existingType.kind === 'nothing') {
      return newType;
    }
    if (newType.kind === 'nothing') {
      return TYPE_UNKNOWN;
    }
    if (isNumericType(existingType) && isNumericType(newType)) {
      return existingType.kind === newType.kind ? existingType : TYPE_NUMBER;
    }
    if (existingType.kind === 'list' && newType.kind === 'list') {
      return makeListType(joinTypes(existingType.elementType, newType.elementType));
    }
    if (existingType.kind === newType.kind) {
      return existingType;
    }

    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot assign ${formatType(newType)} to variable '${varName}' which holds ${formatType(existingType)}.`,
      span,
      `Use a new variable with 'Remember <new name> as ...' or convert the value first.`
    );
  }

  public checkUnary(operator: '-' | 'not', operandType: LexoraType, span: SourceSpan): LexoraType {
    if (operator === '-') {
      if (isUnknown(operandType) || isNumericType(operandType)) {
        return operandType;
      }
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        `Cannot apply unary '-' to ${formatType(operandType)}.`,
        span,
        'Unary negation can only be used with integers or decimals.'
      );
    }

    if (isUnknown(operandType) || operandType.kind === 'boolean') {
      return TYPE_BOOLEAN;
    }
    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot apply 'not' to ${formatType(operandType)}.`,
      span,
      "'not' requires a boolean (true or false) value."
    );
  }

  public checkBinary(
    operator: BinaryOperator,
    left: LexoraType,
    right: LexoraType,
    span: SourceSpan
  ): LexoraType {
    switch (operator) {
      case '+':
        return this.checkPlus(left, right, span);

      case '-':
      case '*':
      case '%':
        this.assertNumericPair(operator, left, right, span);
        if (left.kind === 'integer' && right.kind === 'integer') return TYPE_INTEGER;
        if (left.kind === 'decimal' || right.kind === 'decimal') return TYPE_DECIMAL;
        return isUnknown(left) || isUnknown(right) ? TYPE_UNKNOWN : TYPE_NUMBER;

      case '/':
        this.assertNumericPair(operator, left, right, span);
        return isUnknown(left) || isUnknown(right) ? TYPE_UNKNOWN : TYPE_NUMBER;

      case 'concat':
        return TYPE_STRING;

      case '>':
      case '<':
      case '>=':
      case '<=':
        if (
          (isUnknown(left) || isNumericType(left)) &&
          (isUnknown(right) || isNumericType(right))
        ) {
          return TYPE_BOOLEAN;
        }
        throw new LexoraSemanticError(
          'LEX-SEM-008',
          `Cannot compare ${formatType(left)} and ${formatType(right)} with '${operator}'.`,
          span,
          'Ordering comparisons require two numbers (integers or decimals).'
        );

      case '==':
      case '!=':
        if (
          isUnknown(left) ||
          isUnknown(right) ||
          left.kind === 'nothing' ||
          right.kind === 'nothing' ||
          (isNumericType(left) && isNumericType(right)) ||
          left.kind === right.kind
        ) {
          return TYPE_BOOLEAN;
        }
        throw new LexoraSemanticError(
          'LEX-SEM-008',
          `Cannot compare ${formatType(left)} and ${formatType(right)} for equality.`,
          span,
          'Compare values of matching types, or convert one side first (for example: \'as text\').'
        );

      case 'contains':
        if (isUnknown(left) || left.kind === 'list') {
          return TYPE_BOOLEAN;
        }
        if (left.kind === 'string') {
          if (isUnknown(right) || right.kind === 'string') {
            return TYPE_BOOLEAN;
          }
          throw new LexoraSemanticError(
            'LEX-SEM-008',
            `Cannot check if text contains ${formatType(right)}.`,
            span,
            "Convert the search value using 'as text' before checking with 'contains'."
          );
        }
        throw new LexoraSemanticError(
          'LEX-SEM-008',
          `'contains' requires a list or text on the left side, not ${formatType(left)}.`,
          span,
          "Use 'contains' with a list or string."
        );

      case 'has_key':
        if (!isUnknown(left) && left.kind !== 'dictionary') {
          throw new LexoraSemanticError(
            'LEX-SEM-008',
            `'has key' requires a dictionary on the left side, not ${formatType(left)}.`,
            span,
            "Use 'has key' with a dictionary (for example: 'person has key \"name\"')."
          );
        }
        if (!isUnknown(right) && right.kind !== 'string') {
          throw new LexoraSemanticError(
            'LEX-SEM-008',
            `'has key' requires text as the key name, not ${formatType(right)}.`,
            span,
            'Provide a text key name (for example: \'person has key "age"\').'
          );
        }
        return TYPE_BOOLEAN;

      case 'and':
      case 'or':
        if (
          (isUnknown(left) || left.kind === 'boolean') &&
          (isUnknown(right) || right.kind === 'boolean')
        ) {
          return TYPE_BOOLEAN;
        }
        throw new LexoraSemanticError(
          'LEX-SEM-008',
          `Logical operator '${operator}' requires boolean operands, got ${formatType(left)} and ${formatType(right)}.`,
          span,
          `Ensure both sides of '${operator}' evaluate to true or false.`
        );
    }
  }

  private checkPlus(left: LexoraType, right: LexoraType, span: SourceSpan): LexoraType {
    if (isNumericType(left) && isNumericType(right)) {
      if (left.kind === 'integer' && right.kind === 'integer') return TYPE_INTEGER;
      if (left.kind === 'decimal' || right.kind === 'decimal') return TYPE_DECIMAL;
      return TYPE_NUMBER;
    }
    if (left.kind === 'string' && right.kind === 'string') {
      return TYPE_STRING;
    }
    if (isUnknown(left) && isUnknown(right)) {
      return TYPE_UNKNOWN;
    }
    if (isUnknown(left)) {
      if (isNumericType(right) || right.kind === 'string') return right;
    }
    if (isUnknown(right)) {
      if (isNumericType(left) || left.kind === 'string') return left;
    }

    if (left.kind === 'string' || right.kind === 'string') {
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        `Cannot use '+' between ${formatType(left)} and ${formatType(right)}.`,
        span,
        "Use 'joined with' to concatenate text with other values (for example: '\"Age: \" joined with my age')."
      );
    }

    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot use '+' between ${formatType(left)} and ${formatType(right)}.`,
      span,
      "'+' supports two numbers or two text values."
    );
  }

  private assertNumericPair(
    operator: string,
    left: LexoraType,
    right: LexoraType,
    span: SourceSpan
  ): void {
    if (
      (isUnknown(left) || isNumericType(left)) &&
      (isUnknown(right) || isNumericType(right))
    ) {
      return;
    }
    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Operator '${operator}' requires numeric values, got ${formatType(left)} and ${formatType(right)}.`,
      span,
      'Ensure both operands are integers or decimals.'
    );
  }

  public checkCast(
    sourceType: LexoraType,
    targetType: CastTargetType,
    span: SourceSpan
  ): LexoraType {
    if (targetType === 'text') {
      return TYPE_STRING;
    }

    if (
      isUnknown(sourceType) ||
      isNumericType(sourceType) ||
      sourceType.kind === 'string' ||
      sourceType.kind === 'boolean'
    ) {
      return targetType === 'integer' ? TYPE_INTEGER : TYPE_DECIMAL;
    }

    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot convert ${formatType(sourceType)} to ${targetType}.`,
      span,
      `Only numbers, text, and booleans can be converted to ${targetType}.`
    );
  }

  public assertBooleanCondition(condType: LexoraType, keyword: string, span: SourceSpan): void {
    if (!isUnknown(condType) && condType.kind !== 'boolean') {
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        `Condition in '${keyword}' must evaluate to a boolean (true or false), not ${formatType(condType)}.`,
        span,
        "Use a comparison like 'my age is at least 18' or a boolean value."
      );
    }
  }

  public assertRepeatCount(countType: LexoraType, span: SourceSpan): void {
    if (countType.kind === 'decimal') {
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        'Repeat count must be a whole integer, not a decimal.',
        span,
        'Provide an integer value such as 5.'
      );
    }
    if (!isUnknown(countType) && countType.kind !== 'integer' && countType.kind !== 'number') {
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        `Repeat count must be an integer, not ${formatType(countType)}.`,
        span,
        "Write 'Repeat 5 times' with an integer expression."
      );
    }
  }

  public assertListIterable(iterType: LexoraType, span: SourceSpan): LexoraType {
    if (isUnknown(iterType)) return TYPE_UNKNOWN;
    if (iterType.kind === 'list') return iterType.elementType;
    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot iterate with 'For each' over ${formatType(iterType)}. Expected a list.`,
      span,
      "Pass a list expression after 'in' (for example: 'For each item in my list')."
    );
  }

  public assertListAccess(
    listType: LexoraType,
    indexType: LexoraType | undefined,
    span: SourceSpan
  ): LexoraType {
    if (!isUnknown(listType) && listType.kind !== 'list') {
      throw new LexoraSemanticError(
        'LEX-SEM-008',
        `Cannot access list item on ${formatType(listType)}.`,
        span,
        'Item access requires a list value.'
      );
    }

    if (indexType !== undefined) {
      if (indexType.kind === 'decimal') {
        throw new LexoraSemanticError(
          'LEX-SEM-008',
          'List item index must be a whole integer, not a decimal.',
          span,
          "Use an integer starting at 1 (for example: 'item 1 of fruits')."
        );
      }
      if (!isUnknown(indexType) && indexType.kind !== 'integer' && indexType.kind !== 'number') {
        throw new LexoraSemanticError(
          'LEX-SEM-008',
          `List item index must be an integer, not ${formatType(indexType)}.`,
          span,
          "Use an integer starting at 1 (for example: 'item 1 of fruits')."
        );
      }
    }

    return listType.kind === 'list' ? listType.elementType : TYPE_UNKNOWN;
  }

  public assertLengthTarget(targetType: LexoraType, span: SourceSpan): LexoraType {
    if (
      isUnknown(targetType) ||
      targetType.kind === 'list' ||
      targetType.kind === 'string' ||
      targetType.kind === 'dictionary'
    ) {
      return TYPE_INTEGER;
    }
    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot compute length of ${formatType(targetType)}.`,
      span,
      "'the length of ...' works on lists, dictionaries, and text values."
    );
  }

  public assertKeysTarget(targetType: LexoraType, span: SourceSpan): LexoraType {
    if (isUnknown(targetType) || targetType.kind === 'dictionary') {
      return makeListType(TYPE_STRING);
    }
    throw new LexoraSemanticError(
      'LEX-SEM-008',
      `Cannot get keys of ${formatType(targetType)}.`,
      span,
      "'the keys of ...' requires a dictionary value."
    );
  }
}
