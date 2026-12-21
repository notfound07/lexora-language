import { describe, expect, it } from 'vitest';
import { LexoraRuntimeError } from '../../src/core/errors.js';
import { createLocation, createSpan } from '../../src/core/types.js';
import { Environment } from '../../src/runtime/environment.js';
import { OperationRegistry } from '../../src/runtime/registry.js';
import {
  castValue,
  cloneValue,
  formatValue,
  makeBoolean,
  makeDecimal,
  makeDictionary,
  makeInteger,
  makeList,
  makeString,
  NOTHING_VALUE,
  valuesEqual
} from '../../src/runtime/values.js';
import { TYPE_INTEGER } from '../../src/semantic/scopes.js';

const span = createSpan('test.lex', createLocation(1, 1, 0), createLocation(1, 5, 4));

describe('runtime/values & Environment & OperationRegistry', () => {
  it('enforces value semantics when cloning and comparing lists', () => {
    const listA = makeList([makeInteger(1), makeList([makeString('a')])]);
    const listB = cloneValue(listA);
    expect(valuesEqual(listA, listB)).toBe(true);

    if (listB.kind === 'list' && listB.elements[1]?.kind === 'list') {
      listB.elements[1].elements.push(makeString('b'));
    }

    expect(valuesEqual(listA, listB)).toBe(false);
    expect(formatValue(listA)).toBe('[1, ["a"]]');
    expect(formatValue(listB)).toBe('[1, ["a", "b"]]');
  });

  it('compares numeric, boolean, string, and nothing values properly', () => {
    expect(valuesEqual(makeInteger(5), makeDecimal(5.0))).toBe(true);
    expect(valuesEqual(makeBoolean(true), makeInteger(1))).toBe(false);
    expect(valuesEqual(NOTHING_VALUE, NOTHING_VALUE)).toBe(true);
    expect(formatValue(NOTHING_VALUE)).toBe('nothing');
    expect(formatValue(makeDecimal(-0))).toBe('0');
  });

  it('performs safe type casts and rejects invalid casts', () => {
    expect(castValue(makeInteger(42), 'text', span)).toEqual(makeString('42'));
    expect(castValue(makeString('  -17 '), 'integer', span)).toEqual(makeInteger(-17));
    expect(castValue(makeString('3.14'), 'decimal', span)).toEqual(makeDecimal(3.14));

    expect(() => castValue(makeString('abc'), 'integer', span)).toThrowError(LexoraRuntimeError);
    expect(() => castValue(NOTHING_VALUE, 'decimal', span)).toThrowError(LexoraRuntimeError);
  });

  it('implements lexical Environment lookup, shadowing, and parent updates', () => {
    const parent = new Environment();
    parent.defineVariable('score', makeInteger(10));
    const child = parent.createChild();
    child.defineVariable('local', makeString('inner'));

    expect(child.getVariable('score', span)).toEqual(makeInteger(10));
    child.assignVariable('score', makeInteger(25), span);
    expect(parent.getVariable('score', span)).toEqual(makeInteger(25));

    // Shadowing does not overwrite parent
    child.defineVariable('score', makeInteger(99));
    expect(child.getVariable('score', span)).toEqual(makeInteger(99));
    expect(parent.getVariable('score', span)).toEqual(makeInteger(25));
  });

  it('registers operations explicitly in OperationRegistry and blocks duplicates', () => {
    const reg = new OperationRegistry();
    reg.register({
      name: 'double',
      params: ['n'],
      returnType: TYPE_INTEGER,
      description: 'doubles integer',
      execute: ([n]) => makeInteger((n as { value: number }).value * 2)
    });

    expect(reg.has('double')).toBe(true);
    expect(reg.get('double')?.execute([makeInteger(7)], span)).toEqual(makeInteger(14));
    expect(() =>
      reg.register({
        name: 'double',
        params: ['n'],
        returnType: TYPE_INTEGER,
        description: 'dup',
        execute: () => NOTHING_VALUE
      })
    ).toThrow();
  });

  it('deep-clones, structurally compares, and formats dictionaries safely', () => {
    const original = makeDictionary([
      ['name', makeString('Rahul')],
      [
        'meta',
        makeDictionary([
          ['tags', makeList([makeString('a')])],
          ['nested-key', makeInteger(1)]
        ])
      ]
    ]);
    const copy = cloneValue(original);
    expect(valuesEqual(original, copy)).toBe(true);

    const reordered = makeDictionary([
      [
        'meta',
        makeDictionary([
          ['nested-key', makeInteger(1)],
          ['tags', makeList([makeString('a')])]
        ])
      ],
      ['name', makeString('Rahul')]
    ]);
    expect(valuesEqual(original, reordered)).toBe(true);

    if (copy.kind === 'dictionary') {
      const meta = copy.entries.get('meta');
      if (meta?.kind === 'dictionary') {
        meta.entries.set('extra', makeBoolean(true));
        const tags = meta.entries.get('tags');
        if (tags?.kind === 'list') {
          tags.elements.push(makeString('b'));
        }
      }
    }

    expect(valuesEqual(original, copy)).toBe(false);
    expect(formatValue(original)).toBe(
      '{name: "Rahul", meta: {tags: ["a"], "nested-key": 1}}'
    );
    expect(formatValue(makeDictionary([]))).toBe('{}');
  });
});
