import type { Statement } from '../ast/nodes.js';
import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import type { Environment } from './environment.js';

export type RuntimeValue =
  | StringValue
  | IntegerValue
  | DecimalValue
  | BooleanValue
  | NothingValue
  | ListValue
  | UserFunctionValue;

export interface StringValue {
  readonly kind: 'string';
  readonly value: string;
}

export interface IntegerValue {
  readonly kind: 'integer';
  readonly value: number;
}

export interface DecimalValue {
  readonly kind: 'decimal';
  readonly value: number;
}

export interface BooleanValue {
  readonly kind: 'boolean';
  readonly value: boolean;
}

export interface NothingValue {
  readonly kind: 'nothing';
}

export interface ListValue {
  readonly kind: 'list';
  readonly elements: RuntimeValue[];
}

export interface UserFunctionValue {
  readonly kind: 'function';
  readonly name: string;
  readonly params: readonly string[];
  readonly body: readonly Statement[];
  readonly closure: Environment;
}

export const NOTHING_VALUE: NothingValue = { kind: 'nothing' };
export const TRUE_VALUE: BooleanValue = { kind: 'boolean', value: true };
export const FALSE_VALUE: BooleanValue = { kind: 'boolean', value: false };

export function makeString(value: string): StringValue {
  return { kind: 'string', value };
}

export function makeInteger(value: number): IntegerValue {
  const normalized = Object.is(value, -0) ? 0 : Math.trunc(value);
  return { kind: 'integer', value: normalized };
}

export function makeDecimal(value: number): DecimalValue {
  const normalized = Object.is(value, -0) ? 0 : value;
  return { kind: 'decimal', value: normalized };
}

export function makeBoolean(value: boolean): BooleanValue {
  return value ? TRUE_VALUE : FALSE_VALUE;
}

export function makeList(elements: readonly RuntimeValue[]): ListValue {
  return { kind: 'list', elements: elements.map(cloneValue) };
}

export function isNumericValue(v: RuntimeValue): v is IntegerValue | DecimalValue {
  return v.kind === 'integer' || v.kind === 'decimal';
}

/**
 * Deep-clones mutable values (lists) to preserve Lexora value semantics.
 */
export function cloneValue(value: RuntimeValue): RuntimeValue {
  if (value.kind === 'list') {
    return {
      kind: 'list',
      elements: value.elements.map(cloneValue)
    };
  }
  return value;
}

export function describeRuntimeType(value: RuntimeValue): string {
  switch (value.kind) {
    case 'string':
      return 'text';
    case 'integer':
      return 'integer';
    case 'decimal':
      return 'decimal';
    case 'boolean':
      return 'boolean';
    case 'nothing':
      return 'nothing';
    case 'list':
      return 'list';
    case 'function':
      return 'function';
  }
}

export function valuesEqual(a: RuntimeValue, b: RuntimeValue): boolean {
  if (isNumericValue(a) && isNumericValue(b)) {
    return a.value === b.value;
  }
  if (a.kind !== b.kind) {
    return false;
  }
  switch (a.kind) {
    case 'integer':
    case 'decimal':
      return a.value === (b as IntegerValue | DecimalValue).value;
    case 'string':
      return a.value === (b as StringValue).value;
    case 'boolean':
      return a.value === (b as BooleanValue).value;
    case 'nothing':
      return true;
    case 'list': {
      const bList = b as ListValue;
      if (a.elements.length !== bList.elements.length) return false;
      for (let i = 0; i < a.elements.length; i++) {
        if (!valuesEqual(a.elements[i]!, bList.elements[i]!)) {
          return false;
        }
      }
      return true;
    }
    case 'function':
      return a === b;
  }
}

function formatListElement(value: RuntimeValue): string {
  if (value.kind === 'string') {
    return JSON.stringify(value.value);
  }
  return formatValue(value);
}

export function formatValue(value: RuntimeValue): string {
  switch (value.kind) {
    case 'string':
      return value.value;
    case 'integer':
    case 'decimal':
      return Object.is(value.value, -0) ? '0' : String(value.value);
    case 'boolean':
      return value.value ? 'true' : 'false';
    case 'nothing':
      return 'nothing';
    case 'list':
      return `[${value.elements.map(formatListElement).join(', ')}]`;
    case 'function':
      return `<function ${value.name}>`;
  }
}

export function castValue(
  value: RuntimeValue,
  target: 'text' | 'integer' | 'decimal',
  span: SourceSpan
): RuntimeValue {
  if (target === 'text') {
    return makeString(formatValue(value));
  }

  if (target === 'integer') {
    if (value.kind === 'integer') return value;
    if (value.kind === 'decimal') return makeInteger(Math.trunc(value.value));
    if (value.kind === 'boolean') return makeInteger(value.value ? 1 : 0);
    if (value.kind === 'string') {
      const trimmed = value.value.trim();
      if (!/^-?\d+$/.test(trimmed)) {
        throw new LexoraRuntimeError(
          'LEX-RUN-005',
          `Cannot convert text ${JSON.stringify(value.value)} to an integer.`,
          span,
          'Ensure the text contains only whole digits (with optional leading minus).'
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isSafeInteger(parsed)) {
        throw new LexoraRuntimeError(
          'LEX-RUN-005',
          `Integer value '${trimmed}' is out of safe integer range.`,
          span
        );
      }
      return makeInteger(parsed);
    }
    throw new LexoraRuntimeError(
      'LEX-RUN-005',
      `Cannot convert ${describeRuntimeType(value)} to integer.`,
      span
    );
  }

  // target === 'decimal'
  if (value.kind === 'decimal') return value;
  if (value.kind === 'integer') return makeDecimal(value.value);
  if (value.kind === 'boolean') return makeDecimal(value.value ? 1 : 0);
  if (value.kind === 'string') {
    const trimmed = value.value.trim();
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
      throw new LexoraRuntimeError(
        'LEX-RUN-005',
        `Cannot convert text ${JSON.stringify(value.value)} to a decimal.`,
        span,
        'Ensure the text is a valid number (for example: "3.14").'
      );
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      throw new LexoraRuntimeError(
        'LEX-RUN-005',
        `Decimal value '${trimmed}' is out of finite number range.`,
        span
      );
    }
    return makeDecimal(parsed);
  }
  throw new LexoraRuntimeError(
    'LEX-RUN-005',
    `Cannot convert ${describeRuntimeType(value)} to decimal.`,
    span
  );
}
