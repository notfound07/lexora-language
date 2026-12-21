import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { countStatements } from '../../src/ast/visitor.js';
import { ExitCode, runCli } from '../../src/cli/cli.js';
import {
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError
} from '../../src/core/errors.js';
import { checkSource, runText } from '../../src/core/pipeline.js';
import { createSourceFromText } from '../../src/core/source.js';

describe('V0.2 Stage 1: While loops, Until loops, and standalone End', () => {
  it('executes While loop with zero, one, and multiple iterations', () => {
    // Zero iterations
    const zeroRes = runText(
      [
        'Remember counter as 10',
        'While counter is less than 10',
        '    Say "unreachable"',
        'End',
        'Say counter'
      ].join('\n')
    );
    expect(zeroRes.output).toEqual(['10']);

    // One iteration
    const oneRes = runText(
      [
        'Remember counter as 9',
        'While counter is less than 10',
        '    Say counter',
        '    Increase counter by 1',
        'End while',
        'Say counter'
      ].join('\n')
    );
    expect(oneRes.output).toEqual(['9', '10']);

    // Multiple iterations
    const multiRes = runText(
      [
        'Remember counter as 0',
        'While counter is less than 4',
        '    Say counter',
        '    Increase counter by 1',
        'End',
        'Say "done"'
      ].join('\n')
    );
    expect(multiRes.output).toEqual(['0', '1', '2', '3', 'done']);
  });

  it('executes Until loop with zero, one, and multiple iterations', () => {
    // Zero iterations (condition starts true)
    const zeroRes = runText(
      [
        'Remember counter as 10',
        'Until counter equals 10',
        '    Say "unreachable"',
        'End',
        'Say counter'
      ].join('\n')
    );
    expect(zeroRes.output).toEqual(['10']);

    // One iteration
    const oneRes = runText(
      [
        'Remember counter as 9',
        'Until counter equals 10',
        '    Increase counter by 1',
        '    Say counter',
        'End until'
      ].join('\n')
    );
    expect(oneRes.output).toEqual(['10']);

    // Multiple iterations
    const multiRes = runText(
      [
        'Remember counter as 1',
        'Remember sum as 0',
        'Until counter is greater than 4',
        '    Add counter to sum',
        '    Add 1 to counter',
        'End',
        'Say sum'
      ].join('\n')
    );
    expect(multiRes.output).toEqual(['10']);
  });

  it('supports nested While loops and mixed While / For each / Repeat / If / Function with standalone End', () => {
    const nestedWhile = runText(
      [
        'Remember i as 1',
        'While i is at most 2',
        '    Remember j as 1',
        '    While j is at most 2',
        '        Say (i as text) + "-" + (j as text)',
        '        Increase j by 1',
        '    End',
        '    Increase i by 1',
        'End'
      ].join('\n')
    );
    expect(nestedWhile.output).toEqual(['1-1', '1-2', '2-1', '2-2']);

    const mixedLoops = runText(
      [
        'Create a function called sum matrix rows that accepts rows',
        '    Remember total as 0',
        '    For each row in rows',
        '        Remember idx as 1',
        '        While idx is at most the length of row',
        '            If item idx of row is greater than 0',
        '                Add item idx of row to total',
        '            Otherwise',
        '                Add 0 to total',
        '            End',
        '            Increase idx by 1',
        '        End',
        '    End',
        '    Return total',
        'End',
        'Say run sum matrix rows with [[1, 2], [3, -5, 4]]'
      ].join('\n')
    );
    expect(mixedLoops.output).toEqual(['10']);
    expect(countStatements(mixedLoops.program)).toBeGreaterThan(10);
  });

  it('allows standalone End to close innermost block alongside named V0.1 terminators', () => {
    const res = runText(
      [
        'Create a function called check val that accepts n',
        '    If n is at least 10',
        '        Say "high"',
        '    Otherwise if n is at least 5',
        '        Say "mid"',
        '    Otherwise',
        '        Say "low"',
        '    End',
        'End function',
        'Repeat 2 times',
        '    Run check val with 7',
        'End'
      ].join('\n')
    );
    expect(res.output).toEqual(['mid', 'mid']);
  });

  it('preserves lexical scoping inside While and Until blocks', () => {
    const res = runText(
      [
        'Remember x as 100',
        'Remember i as 0',
        'While i is less than 2',
        '    Remember x as i',
        '    Say x',
        '    Increase i by 1',
        'End',
        'Say x'
      ].join('\n')
    );
    expect(res.output).toEqual(['0', '1', '100']);

    try {
      checkSource(
        createSourceFromText(
          'Remember c as 0\nUntil c is 1\n    Remember secret as 5\n    Add 1 to c\nEnd\nSay (secret)',
          'scope.lex'
        )
      );
      expect.fail('Expected loop-local variable not to leak');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-001');
    }
  });

  it('rejects invalid static and dynamic conditions in While and Until', () => {
    try {
      checkSource(createSourceFromText('While "yes"\nSay 1\nEnd', 'bad-while.lex'));
      expect.fail('Expected static boolean error for While');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-008');
      expect(sem.message).toContain("'While'");
    }

    try {
      checkSource(createSourceFromText('Until 123\nSay 1\nEnd', 'bad-until.lex'));
      expect.fail('Expected static boolean error for Until');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-008');
      expect(sem.message).toContain("'Until'");
    }

    try {
      runText(
        [
          'Create a function called loop on that accepts flag',
          '    While flag',
          '        Say "nope"',
          '    End',
          'End function',
          'Run loop on with "not a boolean"'
        ].join('\n')
      );
      expect.fail('Expected dynamic runtime boolean error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }

    try {
      checkSource(createSourceFromText('While\nSay 1\nEnd', 'empty-while.lex'));
      expect.fail('Expected missing condition error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-010');
    }
  });

  it('rejects missing End, unexpected End, trailing tokens after End, and mismatched named terminators', () => {
    // Missing End
    try {
      checkSource(createSourceFromText('While true\n    Say 1', 'unclosed.lex'));
      expect.fail('Expected unclosed While error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-009');
      expect(syn.message).toContain('While');
    }

    // Outer block still unclosed after inner standalone End
    try {
      checkSource(
        createSourceFromText('If true\n    While true\n        Say 1\n    End', 'inner-only.lex')
      );
      expect.fail('Expected outer If unclosed error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-009');
      expect(syn.message).toContain('If');
    }

    // Unexpected top-level End
    try {
      checkSource(createSourceFromText('End', 'top-end.lex'));
      expect.fail('Expected unexpected End error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-008');
    }

    // Trailing tokens after End
    try {
      checkSource(createSourceFromText('While false\nEnd extra', 'trailing-end.lex'));
      expect.fail('Expected trailing token error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-010');
    }

    // Incorrect named terminators
    const mismatches = [
      'While true\n    Say 1\nEnd if',
      'Until false\n    Say 1\nEnd repeat',
      'If true\n    Say 1\nEnd while',
      'Repeat 2 times\n    Say 1\nEnd until',
      'While true\n    If true\n        Say 1\nEnd while'
    ];
    for (const code of mismatches) {
      try {
        checkSource(createSourceFromText(code, 'mismatch.lex'));
        expect.fail(`Expected mismatch error for:\n${code}`);
      } catch (err) {
        expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-008');
      }
    }
  });

  it('enforces maxLoopIterations infinite loop protection for While and Until', () => {
    try {
      runText('While true\n    Remember x as 1\nEnd', 'inf-while.lex', {
        maxLoopIterations: 25
      });
      expect.fail('Expected loop limit error on infinite While');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }

    try {
      runText('Until false\n    Remember x as 1\nEnd until', 'inf-until.lex', {
        maxLoopIterations: 15
      });
      expect.fail('Expected loop limit error on infinite Until');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }
  });

  it('executes examples/while-loop.lex and examples/until-loop.lex cleanly via CLI', () => {
    const runEx = (file: string) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = runCli(['run', path.resolve(process.cwd(), 'examples', file)], {
        stdout: (line) => out.push(line),
        stderr: (line) => err.push(line)
      });
      return { code, out, err };
    };

    const whileEx = runEx('while-loop.lex');
    expect(whileEx.err).toEqual([]);
    expect(whileEx.code).toBe(ExitCode.Success);
    expect(whileEx.out).toEqual([
      'Counter is 0',
      'Counter is 1',
      'Counter is 2',
      'Counter is 3',
      'Counter is 4',
      'Finished While loop at 5'
    ]);

    const untilEx = runEx('until-loop.lex');
    expect(untilEx.err).toEqual([]);
    expect(untilEx.code).toBe(ExitCode.Success);
    expect(untilEx.out).toEqual([
      'Counter reached 1',
      'Counter reached 2',
      'Counter reached 3',
      'Counter reached 4',
      'Counter reached 5',
      'Loop complete!'
    ]);
  });
});
