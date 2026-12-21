import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExitCode, runCli } from '../../src/cli/cli.js';
import {
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError
} from '../../src/core/errors.js';
import { checkSource, runText } from '../../src/core/pipeline.js';
import { createSourceFromText } from '../../src/core/source.js';
import { Lexer } from '../../src/lexer/lexer.js';
import { SentenceNormalizer } from '../../src/normalizer/normalizer.js';
import { Parser } from '../../src/parser/parser.js';

function stripSpans(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripSpans);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'span' || k === 'nameSpan' || k === 'calleeSpan' || k === 'itemSpan') {
        continue;
      }
      out[k] = stripSpans(v);
    }
    return out;
  }
  return value;
}

function parseProgram(code: string) {
  const source = createSourceFromText(code, 'multiline.lex');
  const lexed = new Lexer().tokenize(source);
  const normalized = new SentenceNormalizer().normalize(lexed);
  return new Parser().parse(normalized, source.filePath);
}

describe('V0.2 Stage 3: Multi-line Expressions', () => {
  it('1. supports multi-line binary arithmetic, unary operators, and string concatenation', () => {
    const res = runText(
      [
        'Remember total as 10 +',
        '    20 +',
        '    30',
        'Set total to total minus',
        '    5',
        'Remember signed as 10 +',
        '    -3',
        'Remember quotient as 100 divided by',
        '    4',
        'Remember combined as "Hello" joined with',
        '    " " combined with',
        '    "Lexora"',
        'Say total',
        'Say signed',
        'Say quotient',
        'Say combined'
      ].join('\n')
    );

    expect(res.output).toEqual(['55', '7', '25', 'Hello Lexora']);
  });

  it('2. supports parenthesized expressions across multiple lines, including nested groups', () => {
    const res = runText(
      [
        'Remember result as (5 +',
        '    10) * 2',
        'Remember nested as (',
        '    (10 +',
        '        20) *',
        '    (2 +',
        '        3)',
        ')',
        'Create a function called compute sum that accepts a and b',
        '    Return (',
        '        a +',
        '        b',
        '    )',
        'End function',
        'Say result',
        'Say nested',
        'Say run compute sum with 8, 9'
      ].join('\n')
    );

    expect(res.output).toEqual(['30', '150', '17']);
  });

  it('3. supports multi-line function declarations, call statements, and call expressions', () => {
    const res = runText(
      [
        'Create a function called format entry that accepts',
        '    label,',
        '    base,',
        '    bonus',
        '    Remember score as base +',
        '        bonus',
        '    Return label joined with (score as text)',
        'End',
        '',
        'Create a function called emit three that accepts',
        '    first,',
        '    second,',
        '    third',
        '    Say first joined with "-" joined with second joined with "-" joined with third',
        'End',
        '',
        'Remember badge as the result of running format entry with',
        '    "Score: ",',
        '    40 + 2,',
        '    8',
        'Say badge',
        '',
        'Remember direct result as run format entry with',
        '    "Next: ",',
        '    10,',
        '    5',
        'Say direct result',
        '',
        'Run emit three with',
        '    (run format entry with "A:", 1, 2),',
        '    "B",',
        '    "C"'
      ].join('\n')
    );

    expect(res.output).toEqual(['Score: 50', 'Next: 15', 'A:3-B-C']);
  });

  it('4. supports multi-line bracket lists, natural lists, indexing phrases, and For each loops', () => {
    const res = runText(
      [
        'Remember words as [',
        '    "Hello",',
        '    "from",',
        '    "Lexora"',
        ']',
        'Remember empty multi as [',
        ']',
        'Remember nums as a list of',
        '    10,',
        '    20 +',
        '        5,',
        '    30',
        'Say the first item of',
        '    words',
        'Say the last item of',
        '    words',
        'Say the length of',
        '    empty multi',
        'Say item (',
        '    1 + 1',
        ') of',
        '    nums',
        'For each w in [',
        '    "one",',
        '    "two"',
        ']',
        '    Say w',
        'End',
        'For each n in',
        '    nums',
        '    Say n',
        'End'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Hello',
      'Lexora',
      '0',
      '25',
      'one',
      'two',
      '10',
      '25',
      '30'
    ]);
  });

  it('5. supports multi-line conditions in If, Otherwise if, While, Until, and Repeat', () => {
    const res = runText(
      [
        'Remember score as 75',
        'If score is',
        '    greater than 90:',
        '    Say "A"',
        'Otherwise if score >',
        '    50 and',
        '    score <= 80 then',
        '    Say "Pass"',
        'Otherwise',
        '    Say "Fail"',
        'End',
        '',
        'Remember step as 0',
        'While step < 3 and',
        '    not false',
        '    Increase step by 1',
        'End',
        'Say step',
        '',
        'Until step is',
        '    greater than or equal to 5',
        '    Increase step by 1',
        'End',
        'Say step',
        '',
        'Remember taps as 0',
        'Repeat 2 +',
        '    1 times',
        '    Increase taps by 1',
        'End',
        'Say taps'
      ].join('\n')
    );

    expect(res.output).toEqual(['Pass', '3', '5', '3']);
  });

  it('6. preserves exact AST precedence and associativity equivalence vs single-line expressions', () => {
    const single = parseProgram(
      [
        'Remember a as 2 + 3 * 4',
        'Remember b as 20 - 5 - 3',
        'Remember c as (5 + 10) * 2',
        'If a > 10 and b is 12 or c equals 99',
        '    Say "ok"',
        'End'
      ].join('\n')
    );

    const multi = parseProgram(
      [
        'Remember a as 2 +',
        '    3 *',
        '    4',
        'Remember b as 20 -',
        '    5 -',
        '    3',
        'Remember c as (5 +',
        '    10) *',
        '    2',
        'If a >',
        '    10 and',
        '    b is 12 or',
        '    c equals 99',
        '    Say "ok"',
        'End'
      ].join('\n')
    );

    expect(stripSpans(multi)).toEqual(stripSpans(single));

    const evalRes = runText(
      [
        'Remember a as 2 +',
        '    3 *',
        '    4',
        'Remember b as 20 -',
        '    5 -',
        '    3',
        'Say a',
        'Say b'
      ].join('\n')
    );
    expect(evalRes.output).toEqual(['14', '12']);
  });

  it('7. handles arbitrary continuation indentation (0, 2, 8 spaces, tabs) and CRLF uniformly', () => {
    const baseline = parseProgram('Remember x as (10 + 20) * 3');
    const variations = [
      'Remember x as (\n10 +\n20) *\n3',
      'Remember x as (\n  10 +\n  20) *\n  3',
      'Remember x as (\n        10 +\n        20) *\n        3',
      'Remember x as (\n\t10 +\n\t\t20) *\n\t3',
      'Remember x as (\r\n    10 +\r\n    20) *\r\n    3'
    ];

    for (const variant of variations) {
      expect(stripSpans(parseProgram(variant))).toEqual(stripSpans(baseline));
      expect(runText(variant).output).toEqual([]);
      expect(runText(`${variant}\nSay x`).output).toEqual(['90']);
    }
  });

  it('8. preserves inline comments, comment-only lines, and blank lines between continued tokens', () => {
    const res = runText(
      [
        'Set total to # should ignore before newline once declared',
        'Remember total as # start value',
        '    10 + # first term',
        '    # mid-expression comment',
        '',
        '    20 +',
        '    # final comment',
        '    30 # end value',
        'Say total'
      ]
        .slice(1)
        .join('\n')
    );

    expect(res.output).toEqual(['60']);
  });

  it('9. preserves strings verbatim inside multi-line expressions and still rejects raw multi-line unclosed strings', () => {
    const res = runText(
      [
        'Remember payload as \'{"k": "10 + 20", "expr": "{x}", "esc": "\\${x}"}\' joined with',
        '    " # not a comment"',
        'Say payload'
      ].join('\n')
    );
    expect(res.output).toEqual(['{"k": "10 + 20", "expr": "{x}", "esc": "${x}"} # not a comment']);

    try {
      runText('Remember s as "unterminated\n    line two"');
      expect.fail('Expected LEX-SYN-001 on unclosed string before newline');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-001');
      expect(syn.span?.start.line).toBe(1);
    }
  });

  it('10. supports continuation right after declaration, assignment, and update clause delimiters', () => {
    const res = runText(
      [
        'Create a function called double it that accepts n',
        '    Return n * 2',
        'End',
        '',
        'Remember a as',
        '    10 + 5',
        'Let b be',
        '    run double it with a',
        'Set a to',
        '    a + b',
        'Increase a by',
        '    5',
        'Add 2 +',
        '    3 to',
        '    a',
        'Subtract 10 from',
        '    a',
        'Say a'
      ].join('\n')
    );

    // a=15, b=30, a=45, a=50, a=55, a=45
    expect(res.output).toEqual(['45']);
  });

  it('11. preserves accurate physical line/column spans and formats offending continuation lines', () => {
    // Syntax error on line 3 of a 3-line expression
    try {
      checkSource(
        createSourceFromText(
          ['Remember x as 10 +', '    20 +', '    * 30'].join('\n'),
          'diag.lex'
        )
      );
      expect.fail('Expected syntax error on line 3');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(3);
      expect(syn.span?.start.column).toBe(5);
      expect(syn.sourceLine).toBe('    * 30');
      const formatted = syn.format();
      expect(formatted).toContain('diag.lex:3:5');
      expect(formatted).toContain('3 |     * 30');
    }

    // Semantic error on line 3 (undefined variable inside multi-line expression)
    try {
      runText(['Remember x as 10 +', '    20 +', '    missingValue'].join('\n'), 'sem.lex');
      expect.fail('Expected semantic error on line 3');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-001');
      expect(sem.span?.start.line).toBe(3);
      expect(sem.span?.start.column).toBe(5);
    }

    // Runtime division-by-zero on line 2 inside multi-line expression
    try {
      runText(['Remember d as 0', 'Remember r as 10 /', '    d'].join('\n'), 'rt.lex');
      expect.fail('Expected runtime error');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-001');
    }
  });

  it('12. rejects unclosed delimiters, mismatched delimiters, trailing separators, and broken JS call syntax', () => {
    // Mismatched [ ... ) across lines stops cleanly and points to line 2
    try {
      runText(['Remember x as [', '    1,', '    2)', 'Say x'].join('\n'), 'mismatch.lex');
      expect.fail('Expected mismatched delimiter error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(3);
      expect(syn.sourceLine).toBe('    2)');
    }

    // Trailing comma in multi-line list
    try {
      runText(['Remember x as [', '    1,', '    2,', ']'].join('\n'), 'comma.lex');
      expect.fail('Expected trailing comma error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-010');
    }

    // Trailing operator at EOF
    try {
      runText('Remember x as 10 +', 'eof-op.lex');
      expect.fail('Expected syntax error at EOF');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-010');
    }

    // Incomplete continuation followed by same-indent statement or End closer does not merge silently
    try {
      runText(['Remember x as', 'Say "hello"'].join('\n'), 'same-indent.lex');
      expect.fail('Expected missing initializer on line 1');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(1);
    }

    try {
      runText(['If true', '    Set x to 10 +', 'End'].join('\n'), 'before-end.lex');
      expect.fail('Expected incomplete expression on line 2');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.span?.start.line).toBe(2);
    }

    // Unsupported JS-style call across lines preserves helpful suggestion
    try {
      runText(['Set message to join(', '    "Hello",', '    "Lexora"', ')'].join('\n'), 'js-call.lex');
      expect.fail('Expected LEX-SYN-010 for JS-style call');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.suggestion).toContain('run');
    }
  });

  it('13. never merges independent adjacent statements or leading operators after complete lines', () => {
    const fnRes = runText(
      [
        'Create a function called check void',
        '    Return',
        '    Say "after"',
        'End',
        'Remember out as run check void',
        'Say out'
      ].join('\n')
    );
    expect(fnRes.output).toEqual(['nothing']);

    // A complete statement followed by `- 3` on a new line must error instead of computing `5 - 3`.
    expect(() => runText(['Remember a as 5', '- 3'].join('\n'))).toThrowError(LexoraSyntaxError);
    expect(() => runText(['Remember a as 5', '+ 3'].join('\n'))).toThrowError(LexoraSyntaxError);
    expect(() => runText(['Say "hello"', '"world"'].join('\n'))).toThrowError(LexoraSyntaxError);
  });

  it('14. checks and runs examples/multiline-expressions.lex and formats CLI multiline diagnostics', () => {
    const examplePath = path.resolve(process.cwd(), 'examples', 'multiline-expressions.lex');
    const out: string[] = [];
    const err: string[] = [];

    const checkCode = runCli(['check', examplePath], {
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line)
    });
    expect(checkCode).toBe(ExitCode.Success);
    expect(err).toEqual([]);

    out.length = 0;
    const runCode = runCli(['run', examplePath], {
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line)
    });
    expect(runCode).toBe(ExitCode.Success);
    expect(err).toEqual([]);
    expect(out).toEqual([
      'Total is: 60',
      'Grouped result: 30',
      'Hello from Lexora',
      'Total is greater than 50',
      'While count reached: 3',
      'Until count reached: 5'
    ]);

    // CLI error formatting displays exact line 2 source text on broken multi-line file
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexora-stage3-'));
    const badFile = path.join(tmpDir, 'bad-multiline.lex');
    try {
      fs.writeFileSync(badFile, ['Remember x as (5 +', '    * 10)'].join('\n'), 'utf8');
      const cliOut: string[] = [];
      const cliErr: string[] = [];
      const badCode = runCli(['run', badFile], {
        stdout: (line) => cliOut.push(line),
        stderr: (line) => cliErr.push(line)
      });
      expect(badCode).toBe(ExitCode.CompileError);
      const rendered = cliErr.join('\n');
      expect(rendered).toContain('bad-multiline.lex:2:5');
      expect(rendered).toContain('2 |     * 10)');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});