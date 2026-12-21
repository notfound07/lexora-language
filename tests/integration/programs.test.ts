import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExitCode, runCli } from '../../src/cli/cli.js';
import { runText } from '../../src/core/pipeline.js';
import { LEXORA_VERSION } from '../../src/core/types.js';

const EXAMPLES_DIR = path.resolve(process.cwd(), 'examples');

function runExample(filename: string) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runCli(['run', path.join(EXAMPLES_DIR, filename)], {
    stdout: (line) => out.push(line),
    stderr: (line) => err.push(line)
  });
  return { code, out, err };
}

describe('integration/complete programs', () => {
  it('runs examples/acceptance.lex with exact expected output', () => {
    const res = runExample('acceptance.lex');
    expect(res.err).toEqual([]);
    expect(res.code).toBe(ExitCode.Success);
    expect(res.out).toEqual([
      'Welcome to Lexora',
      'You are an adult',
      '30'
    ]);
  });

  it('runs examples/hello.lex cleanly', () => {
    const res = runExample('hello.lex');
    expect(res.code).toBe(ExitCode.Success);
    expect(res.out).toEqual([
      'Hello from Lexora',
      `Current version: ${LEXORA_VERSION}`,
      'Programming should speak your language.',
      'true',
      'Ready to explore!'
    ]);
  });

  it('runs examples/lists-and-loops.lex cleanly', () => {
    const res = runExample('lists-and-loops.lex');
    expect(res.code).toBe(ExitCode.Success);
    expect(res.out).toEqual([
      'Total fruits: 4',
      'First fruit: apple',
      'Second fruit: banana',
      'Last fruit: mango',
      '["apple", "banana", "cherry", "mango"]',
      '["apple", "banana", "cherry", "mango", "orange"]',
      'Fruit -> apple',
      'Fruit -> banana',
      'Fruit -> cherry',
      'Fruit -> mango',
      'Repeated count: 3'
    ]);
  });

  it('runs examples/functions-and-recursion.lex cleanly', () => {
    const res = runExample('functions-and-recursion.lex');
    expect(res.code).toBe(ExitCode.Success);
    expect(res.out).toEqual([
      'Hello, Rahul',
      '5! = 120',
      'LEXORA LANGUAGE'
    ]);
  });

  it('runs examples/grade-calculator.lex cleanly', () => {
    const res = runExample('grade-calculator.lex');
    expect(res.code).toBe(ExitCode.Success);
    expect(res.out).toEqual([
      'Score 95 -> Grade A',
      'Score 82 -> Grade B',
      'Score 74 -> Grade C',
      'Score 58 -> Grade F',
      'Average score: 77.25'
    ]);
  });

  it('handles multiline CRLF formatting, mixed casing, trailing periods, and complex scoping', () => {
    const res = runText(
      [
        '# Multiline & case normalization test\r',
        'Remember total as 0.\r',
        'Create a function called accumulate that accepts values:\r',
        '    Remember local sum as 0.\r',
        '    For each n in values:\r',
        '        Add n to local sum.\r',
        '    End for.\r',
        '    Return local sum.\r',
        'End function.\r',
        'REMEMBER numbers AS A LIST OF 10, 20, AND 30.\r',
        'Set total to THE RESULT OF RUNNING accumulate WITH numbers.\r',
        'IF total IS GREATER THAN 50 AND NOT (total IS 0):\r',
        '    TELL ME "Total is " JOINED WITH total.\r',
        'END IF.\r'
      ].join('\n'),
      'crlf.lex'
    );

    expect(res.output).toEqual(['Total is 60']);
  });

  it('guarantees no eval or JS code generation is used when executing strings resembling JS', () => {
    const res = runText(
      [
        'Remember dangerous as "process.exit(1); (() => { throw 99 })()"',
        'Say dangerous'
      ].join('\n')
    );
    expect(res.output).toEqual(['process.exit(1); (() => { throw 99 })()']);
  });
});
