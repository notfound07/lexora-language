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

function parseProgram(code: string, filePath = 'interp.lex') {
  const source = createSourceFromText(code, filePath);
  const lexed = new Lexer().tokenize(source);
  const normalized = new SentenceNormalizer().normalize(lexed);
  return new Parser().parse(normalized, source.filePath);
}

describe('V0.2 Stage 4: String Interpolation', () => {
  it('1. supports basic single-word and multi-word variable interpolation', () => {
    const res = runText(
      [
        'Remember name as "Rahul"',
        'Remember first name as "Ada"',
        'Say "Hello, ${name}!"',
        'Say "Welcome, ${first name}"',
        'Remember just var as "${name}"',
        'Say just var'
      ].join('\n')
    );

    expect(res.output).toEqual(['Hello, Rahul!', 'Welcome, Ada', 'Rahul']);
  });

  it('2. supports multiple and adjacent interpolations in a single string', () => {
    const res = runText(
      [
        'Remember first name as "Rahul"',
        'Remember score as 95',
        'Say "Hello ${first name}, your score is ${score}."',
        'Say "${first name}-${score}-${first name}"',
        'Say "${first name}${score}"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Hello Rahul, your score is 95.',
      'Rahul-95-Rahul',
      'Rahul95'
    ]);
  });

  it('3. formats integer and decimal interpolation results via Lexora formatting rules', () => {
    const res = runText(
      [
        'Remember whole as 42',
        'Remember zero as 0',
        'Remember neg as -7',
        'Remember neg zero as -0',
        'Remember dec as 3.14',
        'Say "${whole}|${zero}|${neg}|${neg zero}|${dec}|${5 / 2}"'
      ].join('\n')
    );

    expect(res.output).toEqual(['42|0|-7|0|3.14|2.5']);
  });

  it('4. formats booleans, nothing, comparisons, and lists cleanly', () => {
    const res = runText(
      [
        'Remember flag as true',
        'Remember empty as nothing',
        'Remember nums as [1, 2, 3]',
        'Remember words as ["a", "b"]',
        'Say "flag=${flag}, other=${not flag}, empty=${empty}, cmp=${10 > 3}"',
        'Say "nums=${nums}, words=${words}"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'flag=true, other=false, empty=nothing, cmp=true',
      'nums=[1, 2, 3], words=["a", "b"]'
    ]);
  });

  it('5. evaluates arithmetic expressions preserving exact Lexora precedence', () => {
    const res = runText(
      [
        'Remember score as 95',
        'Say "Your final score is ${score + 5}."',
        'Say "Precedence: ${2 + 3 * 4} vs grouped: ${(2 + 3) * 4}"',
        'Say "Modulo: ${17 mod 5}, neg: ${-score}"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Your final score is 100.',
      'Precedence: 14 vs grouped: 20',
      'Modulo: 2, neg: -95'
    ]);
  });

  it('6. evaluates user-defined and standard-library function calls inside interpolation', () => {
    const res = runText(
      [
        'Create a function called add two that accepts a and b',
        '    Return a + b',
        'End',
        'Remember label as "lexora"',
        'Say "Sum: ${run add two with 10, 20}"',
        'Say "Sum2: ${the result of running add two with 3, 4}"',
        'Say "Upper: ${run uppercase with label}"'
      ].join('\n')
    );

    expect(res.output).toEqual(['Sum: 30', 'Sum2: 7', 'Upper: LEXORA']);
  });

  it('7. supports nested function calls, parentheses, casts, and list operations inside interpolation', () => {
    const res = runText(
      [
        'Create a function called double it that accepts n',
        '    Return n * 2',
        'End',
        'Create a function called triple it that accepts n',
        '    Return n * 3',
        'End',
        'Remember items as ["alpha", "beta", "gamma"]',
        'Say "Nested: ${run triple it with (run double it with (1 + 2))}"',
        'Say "First=${the first item of items}, Second=${item 2 of items}, Len=${the length of items}"',
        'Say "Cast=${(7 / 2) as integer}"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Nested: 18',
      'First=alpha, Second=beta, Len=3',
      'Cast=3'
    ]);
  });

  it('8. works identically in single-quoted and double-quoted strings including nested quotes & nested interpolation', () => {
    const res = runText(
      [
        'Remember name as "Rahul"',
        'Remember answer as 42',
        'Say "Double: ${name}"',
        "Say 'The answer is ${answer}'",
        'Say "Opposite inner: ${\'Hi, \' joined with name}"',
        "Say 'Opposite outer: ${\"Answer=\" joined with answer}'",
        'Say "Braced inner text: ${\'a}b\'}"',
        'Say "Nested interpolation: ${\'Inner(${answer + 8})\'}"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Double: Rahul',
      'The answer is 42',
      'Opposite inner: Hi, Rahul',
      'Opposite outer: Answer=42',
      'Braced inner text: a}b',
      'Nested interpolation: Inner(50)'
    ]);
  });

  it('9. preserves ordinary literal braces (JSON, JS snippets, single braces) verbatim', () => {
    const res = runText(
      [
        'Remember name as "Rahul"',
        'Say "This is {not interpolation}"',
        'Say "JSON-style text: {\\"name\\": \\"Rahul\\"}"',
        'Say "Mixed JSON: {\\"name\\": \\"${name}\\", \\"v\\": {1}}"',
        'Say "JS snippet: function f(a) { if (a) { return {x: a}; } }"',
        'Say "Lone braces: { and } and }{"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'This is {not interpolation}',
      'JSON-style text: {"name": "Rahul"}',
      'Mixed JSON: {"name": "Rahul", "v": {1}}',
      'JS snippet: function f(a) { if (a) { return {x: a}; } }',
      'Lone braces: { and } and }{'
    ]);
  });

  it('10. handles escaped \\${...} markers and backslashes before interpolation accurately', () => {
    const res = runText(
      [
        'Remember name as "Rahul"',
        'Say "The literal marker is \\${name}"',
        "Say 'Single-quoted literal \\${name + 1}'",
        'Say "Literal backslash + live expr: \\\\${name}"',
        'Say "Literal backslash + escaped marker: \\\\\\${name}"',
        'Say "Mixed \\${kept} and ${name} and \\${}"',
        'Say "Price $5 without braces is literal"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'The literal marker is ${name}',
      'Single-quoted literal ${name + 1}',
      'Literal backslash + live expr: \\Rahul',
      'Literal backslash + escaped marker: \\${name}',
      'Mixed ${kept} and Rahul and ${}',
      'Price $5 without braces is literal'
    ]);
  });

  it('11. rejects empty and whitespace-only interpolation with LEX-SYN-010 and exact span', () => {
    for (const bad of ['Say "Value: ${}"', 'Say "Value: ${   }"', "Say 'Empty: ${ }'"]) {
      try {
        runText(bad, 'empty.lex');
        expect.fail(`Expected empty interpolation syntax error for: ${bad}`);
      } catch (err) {
        const syn = err as LexoraSyntaxError;
        expect(syn.code).toBe('LEX-SYN-010');
        expect(syn.span?.start.line).toBe(1);
        expect(syn.message).toContain('Empty expression');
      }
    }
  });

  it('12. rejects missing closing braces cleanly instead of treating them as literal text', () => {
    const cases = [
      'Remember name as "Rahul"\nSay "Hello, ${name"',
      'Remember name as "Rahul"\nSay "Hello, ${name',
      'Say "Hello, ${"',
      "Say 'Hello, ${1 + (2'",
      'Remember x as 1\nSay "Nested unclosed: ${x + {2}"'
    ];

    for (const bad of cases) {
      try {
        runText(bad, 'unclosed.lex');
        expect.fail(`Expected missing closing brace error for:\n${bad}`);
      } catch (err) {
        expect(err).toBeInstanceOf(LexoraSyntaxError);
        expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-010');
      }
    }
  });

  it('13. rejects malformed expressions, nested braces, comments, and unsupported syntax inside ${...}', () => {
    const cases: Array<{ code: string; expectedCode: string }> = [
      { code: 'Say "Bad: ${1 + }"', expectedCode: 'LEX-SYN-010' },
      { code: 'Say "Bad: ${1 2}"', expectedCode: 'LEX-SYN-010' },
      { code: 'Say "JS call: ${add(1, 2)}"', expectedCode: 'LEX-SYN-010' },
      { code: 'Say "Assign eq: ${x = 5}"', expectedCode: 'LEX-SYN-011' },
      { code: 'Say "Nested brace: ${{1 + 2}}"', expectedCode: 'LEX-SYN-010' },
      { code: 'Remember a as 1\nSay "Nested brace expr: ${a + {b}}"', expectedCode: 'LEX-SYN-010' },
      { code: 'Say "Comment inside: ${10 # nope}"', expectedCode: 'LEX-SYN-003' },
      { code: 'Say "Bad inner escape: ${\'\\q\'}"', expectedCode: 'LEX-SYN-002' },
      { code: 'Say "Unterminated inner: ${\'abc}"', expectedCode: 'LEX-SYN-001' }
    ];

    for (const c of cases) {
      try {
        runText(c.code, 'malformed.lex');
        expect.fail(`Expected ${c.expectedCode} for:\n${c.code}`);
      } catch (err) {
        expect(err).toBeInstanceOf(LexoraSyntaxError);
        expect((err as LexoraSyntaxError).code).toBe(c.expectedCode);
      }
    }
  });

  it('14. catches undefined variables and enforces lexical scoping inside interpolation', () => {
    try {
      runText('Remember ok as 1\nSay "Value: ${missing var}"', 'undef.lex');
      expect.fail('Expected undefined variable error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-001');
      expect(sem.span?.start.line).toBe(2);
      expect(sem.span?.start.column).toBe(15);
    }

    // Variable declared inside an If block is not visible outside in an interpolated string
    try {
      runText(
        ['If true', '    Remember secret as 99', 'End', 'Say "Secret: ${secret}"'].join('\n'),
        'scope.lex'
      );
      expect.fail('Expected block-scope isolation error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-001');
    }

    // Function parameters ARE visible inside interpolation within that function
    const fnRes = runText(
      [
        'Create a function called greet that accepts person',
        '    Return "Hello, ${person}!"',
        'End',
        'Say run greet with "Ada"'
      ].join('\n')
    );
    expect(fnRes.output).toEqual(['Hello, Ada!']);
  });

  it('15. catches invalid function calls, argument arity mismatches, and static type errors inside interpolation', () => {
    expect(() => runText('Say "${run nonexistent}"')).toThrowError(LexoraSemanticError);
    try {
      runText('Say "${run nonexistent}"');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-003');
    }

    try {
      runText(
        [
          'Create a function called pair that accepts a and b',
          '    Return a + b',
          'End',
          'Say "${run pair with 1}"'
        ].join('\n')
      );
      expect.fail('Expected LEX-SEM-005');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-005');
    }

    try {
      runText('Say "${5 + \'text\'}"');
      expect.fail('Expected LEX-SEM-008');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-008');
    }
  });

  it('16. propagates runtime errors and respects loop and recursion execution limits inside interpolation', () => {
    try {
      runText('Remember d as 0\nSay "Div: ${10 / d}"');
      expect.fail('Expected division by zero');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-001');
    }

    try {
      runText('Remember xs as [10, 20]\nSay "OOB: ${item 5 of xs}"');
      expect.fail('Expected out-of-bounds error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-004');
    }

    try {
      runText(
        [
          'Create a function called dive that accepts n',
          '    Return run dive with n + 1',
          'End',
          'Say "${run dive with 0}"'
        ].join('\n'),
        'rec.lex',
        { maxRecursionDepth: 15 }
      );
      expect.fail('Expected recursion depth error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-007');
    }

    try {
      runText(
        [
          'Create a function called spin',
          '    While true',
          '        Remember k as 1',
          '    End',
          '    Return 1',
          'End',
          'Say "${run spin}"'
        ].join('\n'),
        'loop.lex',
        { maxLoopIterations: 20 }
      );
      expect.fail('Expected loop iteration limit error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }
  });

  it('17. evaluates each interpolation strictly left-to-right once at runtime (never at parse/check time)', () => {
    const code = [
      'Remember count as 0',
      'Create a function called next step that accepts tag',
      '    Increase count by 1',
      '    Return tag joined with ":" joined with count',
      'End',
      'Say "Start -> ${run next step with \'A\'} | ${run next step with \'B\'} | ${run next step with \'C\'}"',
      'Say count'
    ].join('\n');

    // Parsing and static semantic checking must not evaluate embedded calls
    const source = createSourceFromText(code, 'order.lex');
    const ast = parseProgram(code, 'order.lex');
    expect(ast.statements.length).toBeGreaterThan(0);
    expect(() => checkSource(source)).not.toThrow();

    const res = runText(code, 'order.lex');
    expect(res.output).toEqual(['Start -> A:1 | B:2 | C:3', '3']);
  });

  it('18. handles escaped quotes, newlines, tabs, and backslashes alongside interpolation', () => {
    const res = runText(
      [
        'Remember name as "Rahul"',
        'Say "She said \\"Hi, ${name}!\\"\\nLine\\t\\\\done"',
        "Say 'It\\'s ${name}\\'s turn \\\\ ok'",
        'Say "C:\\\\Users\\\\${name}\\\\docs"'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'She said "Hi, Rahul!"\nLine\t\\done',
      "It's Rahul's turn \\ ok",
      'C:\\Users\\Rahul\\docs'
    ]);
  });

  it('19. preserves exact physical spans in Stage 3 multi-line expressions and rejects raw newlines inside strings', () => {
    const validFolded = runText(
      [
        'Remember who as "Lexora"',
        'Remember stage as 4',
        'Remember line msg as "Welcome to " joined with',
        '    "${who} Stage ${stage}" joined with',
        '    "!"',
        'Say line msg'
      ].join('\n')
    );
    expect(validFolded.output).toEqual(['Welcome to Lexora Stage 4!']);

    // Syntax error inside interpolated string on line 3 of a folded multi-line expression
    try {
      checkSource(
        createSourceFromText(
          ['Remember a as "top" joined with', '    # comment line', '    "bad: ${1 + }"'].join(
            '\n'
          ),
          'folded-err.lex'
        )
      );
      expect.fail('Expected line-3 syntax error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(3);
      expect(syn.sourceLine).toBe('    "bad: ${1 + }"');
      expect(syn.format()).toContain('folded-err.lex:3:');
      expect(syn.format()).toContain('3 |     "bad: ${1 + }"');
    }

    // Raw newline before closing quote still fails with LEX-SYN-001
    try {
      runText('Remember x as 1\nSay "Hello ${x}\nWorld"', 'raw-nl.lex');
      expect.fail('Expected unterminated string across raw newline');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-001');
      expect(syn.span?.start.line).toBe(2);
    }
  });

  it('20. integrates interpolated strings with conditions, length/contains, Return, and runs Stage 4 CLI example cleanly', () => {
    const res = runText(
      [
        'Remember user as "Ada"',
        'Remember greeting as "Hello, ${user}!"',
        'If greeting is "Hello, Ada!" and greeting contains "Ada"',
        '    Say the length of "Hi ${user}"',
        'End'
      ].join('\n')
    );
    expect(res.output).toEqual(['6']);

    const exPath = path.resolve(process.cwd(), 'examples', 'string-interpolation.lex');
    const out: string[] = [];
    const err: string[] = [];

    const checkCode = runCli(['check', exPath], {
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line)
    });
    expect(checkCode).toBe(ExitCode.Success);
    expect(err).toEqual([]);

    out.length = 0;
    const runCode = runCli(['run', exPath], {
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line)
    });
    expect(runCode).toBe(ExitCode.Success);
    expect(err).toEqual([]);
    expect(out).toEqual([
      'Hello, Rahul!',
      'Your final score is 100.',
      'Single quotes also interpolate: Rahul (95)',
      'Passed: true, ratio: 0.95, extra: nothing',
      'Items (2): ["Lexora", "V0.2"]',
      'Badge: [LANG] Lexora',
      'Multi-line interpolation: [SUM] 100',
      'This is {not interpolation}',
      'JSON-style text: {"name": "Rahul", "score": 95}',
      'Escaped marker: ${name} and literal backslash: \\Rahul'
    ]);
  });
});
