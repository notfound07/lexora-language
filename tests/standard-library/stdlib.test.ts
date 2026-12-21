import { describe, expect, it } from 'vitest';
import { LexoraRuntimeError } from '../../src/core/errors.js';
import { createLocation, createSpan } from '../../src/core/types.js';
import {
  makeBoolean,
  makeDecimal,
  makeInteger,
  makeList,
  makeString
} from '../../src/runtime/values.js';
import { createStandardRegistry } from '../../src/standard-library/stdlib.js';

const span = createSpan('stdlib.lex', createLocation(1, 1, 0), createLocation(1, 10, 9));

describe('standard-library/stdlib', () => {
  const reg = createStandardRegistry();

  it('checks sort element types even for a single item', () => {
    const sort = reg.get('sort')!;
    expect(() => sort.execute([makeList([makeBoolean(true)])], span))
      .toThrowError(expect.objectContaining({ code: 'LEX-RUN-002' }));
    for (const items of [[], [makeInteger(1)], [makeString('a')]]) {
      expect(sort.execute([makeList(items)], span)).toEqual(makeList(items));
    }
  });

  it('checks safe endpoints before returning an empty range', () => {
    const range = reg.get('range')!;
    expect(() => range.execute([makeInteger(Number.MAX_SAFE_INTEGER + 1), makeInteger(0)], span))
      .toThrowError(expect.objectContaining({ code: 'LEX-RUN-006' }));
    expect(range.execute([makeInteger(2), makeInteger(1)], span)).toEqual(makeList([]));
  });

  it('executes math functions safely', () => {
    expect(reg.get('abs')!.execute([makeInteger(-9)], span)).toEqual(makeInteger(9));
    expect(reg.get('round')!.execute([makeDecimal(3.6)], span)).toEqual(makeInteger(4));
    expect(reg.get('floor')!.execute([makeDecimal(3.9)], span)).toEqual(makeInteger(3));
    expect(reg.get('ceil')!.execute([makeDecimal(3.1)], span)).toEqual(makeInteger(4));
    expect(reg.get('minimum')!.execute([makeInteger(8), makeInteger(3)], span)).toEqual(makeInteger(3));
    expect(reg.get('maximum')!.execute([makeInteger(8), makeInteger(3)], span)).toEqual(makeInteger(8));
    expect(reg.get('square root')!.execute([makeInteger(16)], span)).toEqual(makeInteger(4));
    expect(reg.get('power')!.execute([makeInteger(2), makeInteger(5)], span)).toEqual(makeInteger(32));

    expect(() => reg.get('square root')!.execute([makeInteger(-1)], span)).toThrowError(
      LexoraRuntimeError
    );
  });

  it('executes text and list operations cleanly', () => {
    expect(reg.get('uppercase')!.execute([makeString('lexora')], span)).toEqual(
      makeString('LEXORA')
    );
    expect(reg.get('lowercase')!.execute([makeString('LEXORA')], span)).toEqual(
      makeString('lexora')
    );
    expect(reg.get('trim')!.execute([makeString('  hi  ')], span)).toEqual(makeString('hi'));
    expect(reg.get('split')!.execute([makeString('a,b,c'), makeString(',')], span)).toEqual(
      makeList([makeString('a'), makeString('b'), makeString('c')])
    );
    expect(
      reg.get('join')!.execute([makeList([makeInteger(1), makeInteger(2)]), makeString('-')], span)
    ).toEqual(makeString('1-2'));

    expect(
      reg.get('reverse')!.execute([makeList([makeInteger(1), makeInteger(2), makeInteger(3)])], span)
    ).toEqual(makeList([makeInteger(3), makeInteger(2), makeInteger(1)]));
    expect(
      reg.get('sort')!.execute([makeList([makeInteger(3), makeInteger(1), makeInteger(2)])], span)
    ).toEqual(makeList([makeInteger(1), makeInteger(2), makeInteger(3)]));
    expect(reg.get('range')!.execute([makeInteger(1), makeInteger(4)], span)).toEqual(
      makeList([makeInteger(1), makeInteger(2), makeInteger(3), makeInteger(4)])
    );
    expect(
      reg.get('contains')!.execute([makeList([makeString('x'), makeString('y')]), makeString('y')], span)
    ).toEqual(makeBoolean(true));
  });
});
