import { describe, expect, it } from 'vitest';
import { LexoraRuntimeError } from '../../src/core/errors.js';
import { runText } from '../../src/core/pipeline.js';

describe('interpreter & execution pipeline', () => {
  it('executes the Initial Acceptance Program and produces exact expected output', () => {
    const result = runText(
      [
        'Remember my name as "Rahul"',
        'Remember my age as 25',
        'Say "Welcome to Lexora"',
        'If my age is at least 18',
        '    Say "You are an adult"',
        'Otherwise',
        '    Say "You are under 18"',
        'End if',
        'Add 5 to my age',
        'Show my age'
      ].join('\n'),
      'acceptance.lex'
    );

    expect(result.output).toEqual([
      'Welcome to Lexora',
      'You are an adult',
      '30'
    ]);
  });

  it('supports all output verbs, arithmetic, string concat, casts, and comparisons', () => {
    const result = runText(
      [
        'Remember a as 10',
        'Remember b as 3',
        'Say a + b',
        'Show a - b',
        'Display a times b',
        'Print a modulo b',
        'Tell me "Sum: " joined with (a + b)',
        'Remember s as "42" as an integer',
        'Say s + 8'
      ].join('\n')
    );

    expect(result.output).toEqual(['13', '7', '30', '1', 'Sum: 13', '50']);
  });

  it('supports Otherwise if chains, Repeat loops, and For each loops', () => {
    const result = runText(
      [
        'Remember score as 75',
        'If score is at least 90',
        '    Say "A"',
        'Otherwise if score is at least 70',
        '    Say "B"',
        'Otherwise',
        '    Say "C"',
        'End if',
        'Remember counter as 0',
        'Repeat 3 times',
        '    Add 2 to counter',
        'End repeat',
        'Say counter',
        'Remember fruits as a list of "apple", "banana", and "cherry"',
        'For each fruit in fruits',
        '    Say fruit',
        'End for'
      ].join('\n')
    );

    expect(result.output).toEqual(['B', '6', 'apple', 'banana', 'cherry']);
  });

  it('supports user functions, return values, recursion, lexical closures, and stdlib calls', () => {
    const result = runText(
      [
        'Remember prefix as "Result: "',
        'Create a function called factorial that accepts n',
        '    If n is at most 1',
        '        Return 1',
        '    End if',
        '    Return n * the result of running factorial with n - 1',
        'End function',
        'Create a function called format label that accepts value',
        '    Return prefix joined with value',
        'End function',
        'Remember fact five as run factorial with 5',
        'Say run format label with fact five',
        'Say run uppercase with "lexora"'
      ].join('\n')
    );

    expect(result.output).toEqual(['Result: 120', 'LEXORA']);
  });

  it('preserves list value semantics across assignment and function calls', () => {
    const result = runText(
      [
        'Create a function called add item that accepts items and extra',
        '    Add extra to items',
        '    Return items',
        'End function',
        'Remember original as a list of 1, 2',
        'Remember copy as original',
        'Add 3 to copy',
        'Remember updated as run add item with original, 99',
        'Show original',
        'Show copy',
        'Show updated',
        'Show the first item of updated',
        'Show the last item of updated',
        'Show item 2 of updated',
        'Show the length of updated'
      ].join('\n')
    );

    expect(result.output).toEqual([
      '[1, 2]',
      '[1, 2, 3]',
      '[1, 2, 99]',
      '1',
      '99',
      '2',
      '3'
    ]);
  });

  it('enforces configurable loop limits, recursion limits, division by zero, and bounds errors', () => {
    expect(() =>
      runText('Repeat 50 times\n    Say "x"\nEnd repeat', 'limit.lex', { maxLoopIterations: 10 })
    ).toThrowError(LexoraRuntimeError);

    try {
      runText('Repeat 50 times\n    Say "x"\nEnd repeat', 'limit.lex', { maxLoopIterations: 10 });
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }

    try {
      runText(
        'Create a function called inf that accepts n\n    Return run inf with n + 1\nEnd function\nRun inf with 1',
        'rec.lex',
        { maxRecursionDepth: 15 }
      );
      expect.fail('Expected recursion limit error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-007');
    }

    try {
      runText('Remember z as 0\nSay 10 / z');
      expect.fail('Expected division by zero');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-001');
    }

    try {
      runText('Remember xs as [10, 20]\nSay item 0 of xs');
      expect.fail('Expected out-of-bounds error');
    } catch (err) {
      const runErr = err as LexoraRuntimeError;
      expect(runErr.code).toBe('LEX-RUN-004');
      expect(runErr.suggestion).toContain('start at 1');
    }
  });
});
