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

describe('V0.2 Stage 2: Break and Continue', () => {
  it('1-3: supports Break in For each, While, and Until loops (plus Stop loop alias)', () => {
    const forEachRes = runText(
      [
        'Remember numbers as [1, 3, 5, 7, 9]',
        'For each number in numbers',
        '    If number equals 5',
        '        Break',
        '    End',
        '    Say number',
        'End',
        'Say "after for"'
      ].join('\n')
    );
    expect(forEachRes.output).toEqual(['1', '3', 'after for']);

    const whileRes = runText(
      [
        'While true',
        '    Say "Running"',
        '    Break',
        '    Say "Unreachable"',
        'End',
        'Say "after while"'
      ].join('\n')
    );
    expect(whileRes.output).toEqual(['Running', 'after while']);

    const untilRes = runText(
      [
        'Remember n as 0',
        'Until false',
        '    Increase n by 1',
        '    If n is 3',
        '        Stop loop',
        '    End',
        '    Say n',
        'End',
        'Say "after until"'
      ].join('\n')
    );
    expect(untilRes.output).toEqual(['1', '2', 'after until']);
  });

  it('4-6: supports Continue in For each, While, and Until loops (plus Skip to next alias)', () => {
    const forEachRes = runText(
      [
        'Remember numbers as [1, 3, 5, 7]',
        'For each number in numbers',
        '    If number equals 5',
        '        Continue',
        '    End',
        '    Say number',
        'End'
      ].join('\n')
    );
    expect(forEachRes.output).toEqual(['1', '3', '7']);

    const whileRes = runText(
      [
        'Remember i as 0',
        'While i is less than 5',
        '    Increase i by 1',
        '    If i equals 2 or i equals 4',
        '        Continue',
        '    End',
        '    Say i',
        'End'
      ].join('\n')
    );
    expect(whileRes.output).toEqual(['1', '3', '5']);

    const untilRes = runText(
      [
        'Remember i as 0',
        'Until i is 4',
        '    Increase i by 1',
        '    If i is 2',
        '        Skip to next',
        '    End',
        '    Say i',
        'End'
      ].join('\n')
    );
    expect(untilRes.output).toEqual(['1', '3', '4']);
  });

  it('7-8: handles Break and Continue in nested loops affecting only nearest enclosing loop', () => {
    const nestedBreak = runText(
      [
        'Remember outer as 1',
        'While outer is at most 3',
        '    Remember inner as 1',
        '    While inner is at most 5',
        '        If inner is 3',
        '            Break',
        '        End',
        '        Say (outer as text) + ":" + (inner as text)',
        '        Increase inner by 1',
        '    End',
        '    If outer is 2',
        '        Break',
        '    End',
        '    Increase outer by 1',
        'End',
        'Say "done"'
      ].join('\n')
    );
    expect(nestedBreak.output).toEqual(['1:1', '1:2', '2:1', '2:2', 'done']);

    const nestedContinue = runText(
      [
        'For each row in [1, 2, 3]',
        '    If row is 2',
        '        Continue',
        '    End',
        '    For each col in [10, 20, 30]',
        '        If col is 20',
        '            Continue',
        '        End',
        '        Say (row as text) + "-" + (col as text)',
        '    End',
        'End'
      ].join('\n')
    );
    expect(nestedContinue.output).toEqual(['1-10', '1-30', '3-10', '3-30']);
  });

  it('9-10: supports Break and Continue inside nested If / Otherwise if / Otherwise blocks and Repeat loops', () => {
    const res = runText(
      [
        'Remember count as 0',
        'Repeat 6 times',
        '    Increase count by 1',
        '    If count is 1',
        '        Say "first"',
        '    Otherwise if count is 2',
        '        Continue',
        '    Otherwise',
        '        If count is 5',
        '            Break',
        '        End',
        '        Say count',
        '    End',
        'End repeat'
      ].join('\n')
    );
    expect(res.output).toEqual(['first', '3', '4']);
    expect(countStatements(res.program)).toBeGreaterThan(5);
  });

  it('11-12: produces semantic errors for Break and Continue outside loops', () => {
    const outsideCases = [
      'Break',
      'Continue',
      'If true\n    Break\nEnd',
      'If true\n    Continue\nEnd',
      'Create a function called bad stop\n    Break\nEnd function',
      'Create a function called bad skip\n    Continue\nEnd function'
    ];

    for (const code of outsideCases) {
      try {
        checkSource(createSourceFromText(code, 'outside.lex'));
        expect.fail(`Expected LEX-SEM-009 for:\n${code}`);
      } catch (err) {
        expect((err as LexoraSemanticError).code).toBe('LEX-SEM-009');
      }
    }

    // Trailing tokens after Break / Continue are syntax errors
    for (const badSyntax of ['Break now', 'Continue 1', 'Break: now', 'Continue: 1']) {
      expect(() => checkSource(createSourceFromText(badSyntax, 'bad.lex'))).toThrowError(
        LexoraSyntaxError
      );
    }
  });

  it('13-14: enforces independent loop-control boundaries across functions', () => {
    const crossBoundaryCases = [
      [
        'Create a function called helper',
        '    Break',
        'End function',
        'Repeat 3 times',
        '    Run helper',
        'End'
      ].join('\n'),
      [
        'Create a function called helper',
        '    Continue',
        'End function',
        'While true',
        '    Run helper',
        'End'
      ].join('\n'),
      [
        'Repeat 2 times',
        '    Create a function called nested helper',
        '        Break',
        '    End function',
        '    Run nested helper',
        'End'
      ].join('\n'),
      [
        'For each x in [1, 2]',
        '    Create a function called nested helper',
        '        Continue',
        '    End function',
        '    Run nested helper',
        'End'
      ].join('\n')
    ];

    for (const code of crossBoundaryCases) {
      try {
        checkSource(createSourceFromText(code, 'boundary.lex'));
        expect.fail(`Expected LEX-SEM-009 across function boundary:\n${code}`);
      } catch (err) {
        const sem = err as LexoraSemanticError;
        expect(sem.code).toBe('LEX-SEM-009');
        expect(sem.message).toContain('function boundary');
      }
    }
  });

  it('15-16: keeps function calls and Return inside loops working independently', () => {
    const res = runText(
      [
        'Create a function called inner search that accepts limit',
        '    Remember idx as 0',
        '    While idx is less than 10',
        '        Increase idx by 1',
        '        If idx is 2',
        '            Continue',
        '        End',
        '        If idx is greater than limit',
        '            Break',
        '        End',
        '        Say "inner " + (idx as text)',
        '    End',
        '    Return idx',
        'End function',
        'Create a function called find match that accepts items',
        '    For each x in items',
        '        For each y in [10, 20]',
        '            If x + y is 25',
        '                Return x * 100 + y',
        '            End',
        '        End',
        '    End',
        '    Return 0',
        'End function',
        'For each outer in [1, 2]',
        '    Remember r as run inner search with 3',
        '    Say "outer " + (outer as text) + " got " + (r as text)',
        'End',
        'Say run find match with [3, 5, 7]'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'inner 1',
      'inner 3',
      'outer 1 got 4',
      'inner 1',
      'inner 3',
      'outer 2 got 4',
      '520'
    ]);
  });

  it('17-18: enforces maxLoopIterations with Continue and never swallows runtime errors', () => {
    try {
      runText(
        [
          'Remember i as 0',
          'While true',
          '    Increase i by 1',
          '    Continue',
          'End'
        ].join('\n'),
        'inf-continue.lex',
        { maxLoopIterations: 20 }
      );
      expect.fail('Expected loop iteration limit error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }

    try {
      runText(
        [
          'Remember z as 0',
          'Repeat 3 times',
          '    Say 10 / z',
          '    Break',
          'End'
        ].join('\n')
      );
      expect.fail('Expected division by zero runtime error not to be swallowed');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-001');
    }
  });

  it('executes Stage 2 example .lex files via the CLI', () => {
    const runEx = (file: string) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = runCli(['run', path.resolve(process.cwd(), 'examples', file)], {
        stdout: (line) => out.push(line),
        stderr: (line) => err.push(line)
      });
      return { code, out, err };
    };

    const breakEx = runEx('break-loop.lex');
    expect(breakEx.err).toEqual([]);
    expect(breakEx.code).toBe(ExitCode.Success);
    expect(breakEx.out).toEqual(['1', '2', '3', '4', 'Loop stopped at 5']);

    const continueEx = runEx('continue-loop.lex');
    expect(continueEx.err).toEqual([]);
    expect(continueEx.code).toBe(ExitCode.Success);
    expect(continueEx.out).toEqual(['1', '2', '3', '4', '6', '7']);

    const nestedEx = runEx('nested-loop-control.lex');
    expect(nestedEx.err).toEqual([]);
    expect(nestedEx.code).toBe(ExitCode.Success);
    expect(nestedEx.out).toEqual([
      'Row 1, Col 1',
      'Row 1, Col 3',
      'Row 3, Col 1',
      'Row 3, Col 3',
      'Finished nested search'
    ]);
  });
});
