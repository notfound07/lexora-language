import { registerData } from './data.js';
import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { OperationRegistry } from '../runtime/registry.js';
import {
  castValue,
  describeRuntimeType,
  formatValue,
  isNumericValue,
  makeBoolean,
  makeDecimal,
  makeInteger,
  makeList,
  makeString,
  valuesEqual,
  type RuntimeValue
} from '../runtime/values.js';
import {
  TYPE_BOOLEAN,
  TYPE_DECIMAL,
  TYPE_INTEGER,
  TYPE_NUMBER,
  TYPE_STRING,
  makeListType
} from '../semantic/scopes.js';

const MAX_RANGE_LENGTH = 100_000;

function requireNumber(val: RuntimeValue, opName: string, span: SourceSpan): number {
  if (!isNumericValue(val)) {
    throw new LexoraRuntimeError(
      'LEX-RUN-002',
      `Operation '${opName}' expects a number, got ${describeRuntimeType(val)}.`,
      span
    );
  }
  return val.value;
}

function requireInteger(val: RuntimeValue, opName: string, span: SourceSpan): number {
  if (val.kind !== 'integer') {
    throw new LexoraRuntimeError(
      'LEX-RUN-002',
      `Operation '${opName}' expects an integer, got ${describeRuntimeType(val)}.`,
      span
    );
  }
  return val.value;
}

function requireString(val: RuntimeValue, opName: string, span: SourceSpan): string {
  if (val.kind !== 'string') {
    throw new LexoraRuntimeError(
      'LEX-RUN-002',
      `Operation '${opName}' expects text, got ${describeRuntimeType(val)}.`,
      span
    );
  }
  return val.value;
}

function requireList(val: RuntimeValue, opName: string, span: SourceSpan): readonly RuntimeValue[] {
  if (val.kind !== 'list') {
    throw new LexoraRuntimeError(
      'LEX-RUN-002',
      `Operation '${opName}' expects a list, got ${describeRuntimeType(val)}.`,
      span
    );
  }
  return val.elements;
}

function numberToRuntime(n: number, span: SourceSpan): RuntimeValue {
  if (!Number.isFinite(n)) {
    throw new LexoraRuntimeError(
      'LEX-RUN-001',
      'Numeric result is not finite.',
      span
    );
  }
  return Number.isInteger(n) ? makeInteger(n) : makeDecimal(n);
}

/**
 * Registers Lexora's offline, deterministic standard library operations.
 */
export function createStandardRegistry(): OperationRegistry {
  const registry = new OperationRegistry();

  // Numeric operations
  registry.register({
    name: 'abs',
    params: ['number'],
    returnType: TYPE_NUMBER,
    description: 'Returns the absolute value of a number.',
    execute: ([x], span) => {
      const n = requireNumber(x!, 'abs', span);
      return x!.kind === 'integer' ? makeInteger(Math.abs(n)) : makeDecimal(Math.abs(n));
    }
  });

  registry.register({
    name: 'round',
    params: ['number'],
    returnType: TYPE_INTEGER,
    description: 'Rounds a number to the nearest integer.',
    execute: ([x], span) => makeInteger(Math.round(requireNumber(x!, 'round', span)))
  });

  registry.register({
    name: 'floor',
    params: ['number'],
    returnType: TYPE_INTEGER,
    description: 'Rounds a number down to the nearest integer.',
    execute: ([x], span) => makeInteger(Math.floor(requireNumber(x!, 'floor', span)))
  });

  registry.register({
    name: 'ceil',
    params: ['number'],
    returnType: TYPE_INTEGER,
    description: 'Rounds a number up to the nearest integer.',
    execute: ([x], span) => makeInteger(Math.ceil(requireNumber(x!, 'ceil', span)))
  });

  registry.register({
    name: 'minimum',
    params: ['first', 'second'],
    returnType: TYPE_NUMBER,
    description: 'Returns the smaller of two numbers.',
    execute: ([a, b], span) => {
      const na = requireNumber(a!, 'minimum', span);
      const nb = requireNumber(b!, 'minimum', span);
      return na <= nb ? a! : b!;
    }
  });

  registry.register({
    name: 'maximum',
    params: ['first', 'second'],
    returnType: TYPE_NUMBER,
    description: 'Returns the larger of two numbers.',
    execute: ([a, b], span) => {
      const na = requireNumber(a!, 'maximum', span);
      const nb = requireNumber(b!, 'maximum', span);
      return na >= nb ? a! : b!;
    }
  });

  registry.register({
    name: 'square root',
    params: ['number'],
    returnType: TYPE_DECIMAL,
    description: 'Returns the square root of a non-negative number.',
    execute: ([x], span) => {
      const n = requireNumber(x!, 'square root', span);
      if (n < 0) {
        throw new LexoraRuntimeError(
          'LEX-RUN-002',
          `Cannot take the square root of negative number ${n}.`,
          span
        );
      }
      return numberToRuntime(Math.sqrt(n), span);
    }
  });

  registry.register({
    name: 'power',
    params: ['base', 'exponent'],
    returnType: TYPE_NUMBER,
    description: 'Raises base to the given exponent.',
    execute: ([base, exp], span) => {
      const b = requireNumber(base!, 'power', span);
      const e = requireNumber(exp!, 'power', span);
      return numberToRuntime(Math.pow(b, e), span);
    }
  });

  // Text operations
  registry.register({
    name: 'uppercase',
    params: ['text'],
    returnType: TYPE_STRING,
    description: 'Converts text to uppercase.',
    execute: ([t], span) => makeString(requireString(t!, 'uppercase', span).toUpperCase())
  });

  registry.register({
    name: 'lowercase',
    params: ['text'],
    returnType: TYPE_STRING,
    description: 'Converts text to lowercase.',
    execute: ([t], span) => makeString(requireString(t!, 'lowercase', span).toLowerCase())
  });

  registry.register({
    name: 'trim',
    params: ['text'],
    returnType: TYPE_STRING,
    description: 'Removes leading and trailing whitespace from text.',
    execute: ([t], span) => makeString(requireString(t!, 'trim', span).trim())
  });

  registry.register({
    name: 'split',
    params: ['text', 'separator'],
    returnType: makeListType(TYPE_STRING),
    description: 'Splits text into a list using the given separator.',
    execute: ([t, sep], span) => {
      const text = requireString(t!, 'split', span);
      const separator = requireString(sep!, 'split', span);
      return makeList(text.split(separator).map(makeString));
    }
  });

  registry.register({
    name: 'join',
    params: ['items', 'separator'],
    returnType: TYPE_STRING,
    description: 'Joins a list of text or primitive values using a separator.',
    execute: ([items, sep], span) => {
      const els = requireList(items!, 'join', span);
      const separator = requireString(sep!, 'join', span);
      const parts = els.map((el) => formatValue(el));
      return makeString(parts.join(separator));
    }
  });

  // List & collection operations
  registry.register({
    name: 'length',
    params: ['collection'],
    returnType: TYPE_INTEGER,
    description: 'Returns the number of items in a list or characters in text.',
    execute: ([col], span) => {
      if (col!.kind === 'list') return makeInteger(col!.elements.length);
      if (col!.kind === 'string') return makeInteger(col!.value.length);
      throw new LexoraRuntimeError(
        'LEX-RUN-002',
        `Operation 'length' expects a list or text, got ${describeRuntimeType(col!)}.`,
        span
      );
    }
  });

  registry.register({
    name: 'contains',
    params: ['collection', 'target'],
    returnType: TYPE_BOOLEAN,
    description: 'Checks whether a list contains an item or text contains a substring.',
    execute: ([col, target], span) => {
      if (col!.kind === 'list') {
        return makeBoolean(col!.elements.some((el) => valuesEqual(el, target!)));
      }
      if (col!.kind === 'string') {
        const sub = requireString(target!, 'contains', span);
        return makeBoolean(col!.value.includes(sub));
      }
      throw new LexoraRuntimeError(
        'LEX-RUN-002',
        `Operation 'contains' expects a list or text, got ${describeRuntimeType(col!)}.`,
        span
      );
    }
  });

  registry.register({
    name: 'reverse',
    params: ['items'],
    returnType: makeListType(),
    description: 'Returns a new list with items in reverse order.',
    execute: ([items], span) => {
      const els = requireList(items!, 'reverse', span);
      return makeList([...els].reverse());
    }
  });

  registry.register({
    name: 'sort',
    params: ['items'],
    returnType: makeListType(),
    description: 'Returns a new sorted copy of a list of numbers or text.',
    execute: ([items], span) => {
      const els = requireList(items!, 'sort', span);
      if (els.length <= 1) {
        return makeList(els);
      }
      if (els.every(isNumericValue)) {
        const sorted = [...els].sort((a, b) => a.value - b.value);
        return makeList(sorted);
      }
      if (els.every((el): el is { kind: 'string'; value: string } => el.kind === 'string')) {
        const sorted = [...els].sort((a, b) =>
          a.value < b.value ? -1 : a.value > b.value ? 1 : 0
        );
        return makeList(sorted);
      }
      throw new LexoraRuntimeError(
        'LEX-RUN-002',
        "Operation 'sort' requires all list items to be numbers or all items to be text.",
        span
      );
    }
  });

  registry.register({
    name: 'range',
    params: ['start', 'end'],
    returnType: makeListType(TYPE_INTEGER),
    description: 'Creates an inclusive list of integers from start to end.',
    execute: ([startVal, endVal], span) => {
      const start = requireInteger(startVal!, 'range', span);
      const end = requireInteger(endVal!, 'range', span);
      if (end < start) {
        return makeList([]);
      }
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)) {
        throw new LexoraRuntimeError('LEX-RUN-006','Range endpoints must be safe integers.',span);
      }
      const len = end - start + 1;
      if (len > MAX_RANGE_LENGTH) {
        throw new LexoraRuntimeError(
          'LEX-RUN-006',
          `Range length ${len} exceeds maximum allowed size (${MAX_RANGE_LENGTH}).`,
          span
        );
      }
      const out: RuntimeValue[] = [];
      for (let i = start; i <= end; i++) {
        out.push(makeInteger(i));
      }
      return makeList(out);
    }
  });

  // Conversions
  registry.register({
    name: 'to text',
    params: ['value'],
    returnType: TYPE_STRING,
    description: 'Converts a value to its text representation.',
    execute: ([val], span) => castValue(val!, 'text', span)
  });

  registry.register({
    name: 'to integer',
    params: ['value'],
    returnType: TYPE_INTEGER,
    description: 'Converts a value to an integer.',
    execute: ([val], span) => castValue(val!, 'integer', span)
  });

  registry.register({
    name: 'to decimal',
    params: ['value'],
    returnType: TYPE_DECIMAL,
    description: 'Converts a value to a decimal.',
    execute: ([val], span) => castValue(val!, 'decimal', span)
  });

  registry.register({name:'map items',params:['items','callback'],returnType:makeListType(),
    description:'Apply a function to each list element.',
    execute:([items,fn],span,invoke)=>{
      if(!invoke || fn?.kind!=='function') throw new LexoraRuntimeError('LEX-RUN-002','Expected a callback function.',span);
      return makeList(requireList(items!,'map items',span).map(item=>invoke(fn,[item])));
    }
  });
  registerData(registry);
  return registry;
}
