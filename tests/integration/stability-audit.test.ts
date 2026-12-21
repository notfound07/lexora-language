import { describe, expect, it } from 'vitest';
import type { Statement } from '../../src/ast/nodes.js';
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

function parseAst(text: string): readonly Statement[] {
  const source = createSourceFromText(text, 'audit.lex');
  const lines = new Lexer().tokenize(source);
  const norm = new SentenceNormalizer().normalize(lines);
  return new Parser().parse(norm, source.filePath).statements;
}

function stripSpans(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(stripSpans);
  }
  if (obj !== null && typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k === 'span' || k === 'nameSpan' || k === 'targetSpan' || k === 'itemSpan' || k === 'calleeSpan') {
        continue;
      }
      out[k] = stripSpans(v);
    }
    return out;
  }
  return obj;
}

describe('stability audit: phrase variations & AST equivalence', () => {
  it('normalizes equivalent statement and expression phrases to identical ASTs', () => {
    const outputVariants = [
      'Say "hi"',
      'Show "hi".',
      'DISPLAY "hi"',
      'print "hi"',
      'tell   me   "hi" .'
    ];
    const baseOutput = stripSpans(parseAst(outputVariants[0]!));
    for (const variant of outputVariants.slice(1)) {
      expect(stripSpans(parseAst(variant))).toEqual(baseOutput);
    }

    const declVariants = [
      'Remember score as 10',
      'Create score as 10',
      'Define score as 10',
      'Let score be 10'
    ];
    const baseDecl = stripSpans(parseAst(declVariants[0]!));
    for (const variant of declVariants.slice(1)) {
      expect(stripSpans(parseAst(variant))).toEqual(baseDecl);
    }

    const assignVariants = [
      'Set score to 20',
      'Change score to 20',
      'Update score to 20'
    ];
    const baseAssign = stripSpans(parseAst(assignVariants[0]!));
    for (const variant of assignVariants.slice(1)) {
      expect(stripSpans(parseAst(variant))).toEqual(baseAssign);
    }

    const fnVariants = [
      'Create a function called calc that accepts a and b\nReturn a + b\nEnd function',
      'Create function called calc that accepts a, b\nGive back a plus b\nEnd function',
      'Define a function called calc that accepts a, and b:\nReturn a + b.\nEnd function',
      'Define function called calc that accepts a and b\nReturn a + b\nEnd function'
    ];
    const baseFn = stripSpans(parseAst(fnVariants[0]!));
    for (const variant of fnVariants.slice(1)) {
      expect(stripSpans(parseAst(variant))).toEqual(baseFn);
    }

    const compVariants = [
      'If x >= 10 then:\nSay x\nOtherwise if x != 0\nSay x\nOtherwise:\nSay x\nEnd if',
      'IF x is at least 10\nSay x\nElse if x is not equal to 0\nSay x\nElse\nSay x\nEnd if',
      'If x is greater than or equal to 10\nSay x\nOtherwise if x does not equal 0\nSay x\nOtherwise\nSay x\nEnd if'
    ];
    const baseComp = stripSpans(parseAst(compVariants[0]!));
    for (const variant of compVariants.slice(1)) {
      expect(stripSpans(parseAst(variant))).toEqual(baseComp);
    }

    const listVariants = [
      'Remember xs as an empty list\nRemember n as the length of xs',
      'Remember xs as a new list\nRemember n as size of xs',
      'Remember xs as []\nRemember n as the number of items in xs'
    ];
    const baseList = stripSpans(parseAst(listVariants[0]!));
    for (const variant of listVariants.slice(1)) {
      expect(stripSpans(parseAst(variant))).toEqual(baseList);
    }
  });
});

describe('stability audit: strings, expressions, and precedence', () => {
  it('preserves string literals, quotes, escapes, hashes, and keyword-like text verbatim', () => {
    const res = runText(
      [
        'Remember s1 as "Say \\"Hello\\" # not a comment\\n\\tEnd if"',
        "Remember s2 as 'It\\'s #fine and Remember is at least'",
        'Remember s3 as ""',
        'Remember running total as 42',
        'Say s1',
        'Say s2',
        'Say the length of s3',
        'Say s2 contains "Remember"',
        'Say "Count: " concatenated with running total',
        'Say "Count: " combined with running total'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Say "Hello" # not a comment\n\tEnd if',
      "It's #fine and Remember is at least",
      '0',
      'true',
      'Count: 42',
      'Count: 42'
    ]);
  });

  it('handles logical not below comparisons, short-circuiting, and call expressions inside conditions', () => {
    const res = runText(
      [
        'Create a function called add two that accepts a and b',
        '    Return a + b',
        'End function',
        'Create a function called check positive that accepts n',
        '    Return n > 0',
        'End function',
        'Remember nums as [1, 2, 3]',
        'If not nums contains 5',
        '    Say "missing 5"',
        'End if',
        'If not 5 is 3',
        '    Say "not equal"',
        'End if',
        'If the result of running add two with 2, 3 is 5',
        '    Say "call eq works"',
        'End if',
        'If run check positive with 5 and run check positive with 10',
        '    Say "both positive"',
        'End if',
        'If false and (10 / 0 is 0)',
        '    Say "unreachable"',
        'Otherwise',
        '    Say "short-circuit and"',
        'End if',
        'If true or (10 / 0 is 0)',
        '    Say "short-circuit or"',
        'End if'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'missing 5',
      'not equal',
      'call eq works',
      'both positive',
      'short-circuit and',
      'short-circuit or'
    ]);
  });

  it('supports list phrases directly as target expressions', () => {
    const res = runText(
      [
        'Say the first item of a list of 10, 20, 30',
        'Say the last item of a list of "a", "b", "c"',
        'Say item 2 of a list of 100, 200, 300',
        'Say the length of a list of 1, 2, 3, 4'
      ].join('\n')
    );
    expect(res.output).toEqual(['10', 'c', '200', '4']);
  });
});

describe('stability audit: nested conditions, loops, recursion, and scopes', () => {
  it('handles nested conditions inside loops, 0/1 iterations, and list snapshot iteration', () => {
    const res = runText(
      [
        'Remember items as [1, 2, 3]',
        'Remember sum as 0',
        'For each x in items',
        '    Add 10 to items',
        '    If x is at least 2',
        '        Repeat x times',
        '            Add 1 to sum',
        '        End repeat',
        '    Otherwise',
        '        Repeat 1 time',
        '            Add 100 to sum',
        '        End repeat',
        '    End if',
        'End for',
        'Repeat 0 times',
        '    Say "never"',
        'End repeat',
        'For each y in an empty list',
        '    Say "never"',
        'End for',
        'Say sum',
        'Say the length of items'
      ].join('\n')
    );

    expect(res.output).toEqual(['105', '6']);
  });

  it('supports mutual recursion, closures, early returns, void returns, and nested functions', () => {
    const res = runText(
      [
        'Create a function called check even that accepts n',
        '    If n is 0',
        '        Return true',
        '    End if',
        '    Return run check odd with n - 1',
        'End function',
        'Create a function called check odd that accepts n',
        '    If n is 0',
        '        Return false',
        '    End if',
        '    Return run check even with n - 1',
        'End function',
        'Create a function called find first over that accepts xs and limit',
        '    For each item in xs',
        '        If item is greater than limit',
        '            Return item',
        '        End if',
        '    End for',
        '    Return',
        'End function',
        'Create a function called outer that accepts base',
        '    Create a function called inner that accepts delta',
        '        Return base + delta',
        '    End function',
        '    Return run inner with 7',
        'End function',
        'Say run check even with 6',
        'Say run check odd with 5',
        'Say run find first over with [2, 4, 9, 1], 5',
        'Say run find first over with [1, 2], 5',
        'Say run outer with 35'
      ].join('\n')
    );

    expect(res.output).toEqual(['true', 'true', '9', 'nothing', '42']);
  });

  it('maintains lexical scoping, shadowing, and outer reassignment across blocks and functions', () => {
    const res = runText(
      [
        'Remember x as 10',
        'Create a function called bump',
        '    Add 5 to x',
        'End function',
        'Create a function called shadow test',
        '    Remember x as 99',
        '    Say x',
        'End function',
        'If true',
        '    Remember x as 50',
        '    Say x',
        'End if',
        'Run shadow test',
        'Say x',
        'Run bump',
        'Say x',
        'Increase x by 2',
        'Decrease x by 1',
        'Multiply x by 2',
        'Divide x by 4',
        'Say x'
      ].join('\n')
    );

    expect(res.output).toEqual(['50', '99', '10', '15', '8']);
  });

  it('widens numeric variable types statically when adding/dividing dynamic or decimal expressions', () => {
    const res = runText(
      [
        'Remember total as 0',
        'Add (5 / 2) to total',
        'Divide total by 2',
        'Say total'
      ].join('\n')
    );
    expect(res.output).toEqual(['1.25']);
  });
});

describe('stability audit: malformed, ambiguous, type, and runtime errors', () => {
  it('handles empty and comment-only files cleanly', () => {
    expect(runText('').output).toEqual([]);
    expect(runText('# Only comments\n   # Second comment\n').output).toEqual([]);
  });

  it('catches malformed function declarations, missing with, invalid numbers, and tab carets', () => {
    const fnMissingName = [
      'Create a function',
      'Define function',
      'Create function',
      'Define a function'
    ];
    for (const line of fnMissingName) {
      expect(() => checkSource(createSourceFromText(line, 'bad.lex'))).toThrowError(
        LexoraSyntaxError
      );
      try {
        checkSource(createSourceFromText(line, 'bad.lex'));
      } catch (err) {
        const syn = err as LexoraSyntaxError;
        expect(syn.code).toBe('LEX-SYN-007');
        expect(syn.message).toContain('Expected a function name');
      }
    }

    // Valid V0.2 declarations omitting `called` parse cleanly
    expect(() =>
      checkSource(createSourceFromText('Create a function greet\nSay "hi"\nEnd', 'ok.lex'))
    ).not.toThrow();
    expect(() =>
      checkSource(createSourceFromText('Define function ping\nSay "pong"\nEnd function', 'ok.lex'))
    ).not.toThrow();

    try {
      checkSource(createSourceFromText('Create a function called greet that uses name', 'bad.lex'));
      expect.fail('Expected bad that clause');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-006');
      expect(syn.format()).toContain('Create a function called greet that uses name');
    }

    try {
      checkSource(createSourceFromText('Create a function called greet that', 'bad.lex'));
      expect.fail('Expected trailing that error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-006');
    }

    try {
      checkSource(createSourceFromText('Run greet "Rahul"', 'bad.lex'));
      expect.fail('Expected missing with hint');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-006');
      expect(syn.suggestion).toContain("Run greet with");
    }

    try {
      checkSource(createSourceFromText('Remember huge as 99999999999999999999999999', 'bad.lex'));
      expect.fail('Expected safe integer error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-004');
    }

    try {
      checkSource(createSourceFromText('\tSay @', 'tab.lex'));
      expect.fail('Expected tab-aligned caret error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.format()).toContain('1 | \tSay @');
      expect(syn.format()).toContain('  | \t    ^');
    }

    try {
      checkSource(createSourceFromText('If 1 < 2 < 3\nSay "ok"\nEnd if', 'chain.lex'));
      expect.fail('Expected chained comparison rejection');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-010');
    }

    try {
      checkSource(createSourceFromText('Create a function called is even\nEnd function', 'kw.lex'));
      expect.fail('Expected reserved keyword rejection in function name');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-007');
    }
  });

  it('catches static and dynamic type errors and enforces runtime safety limits', () => {
    try {
      runText('Remember age as 25\nSet age to "twenty"');
      expect.fail('Expected assignment type error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-008');
    }

    try {
      runText('Create a function called add one that accepts x\nReturn x + 1\nEnd function\nSay run add one with "abc"');
      expect.fail('Expected dynamic type mismatch');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }

    try {
      runText('Remember a as 1\nCreate a function called b that accepts n\nReturn run c with n\nEnd function\nCreate a function called c that accepts n\nReturn run b with n\nEnd function\nSay run b with a', 'mut.lex', { maxRecursionDepth: 10 });
      expect.fail('Expected mutual recursion depth limit');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-007');
    }

    try {
      runText('Repeat 5 times\nRepeat 5 times\nSay "x"\nEnd repeat\nEnd repeat', 'nested.lex', {
        maxLoopIterations: 12
      });
      expect.fail('Expected nested loop budget error');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }

    // Deterministic string sort check (ASCII / code-unit ordering regardless of host OS locale)
    const sorted = runText('Remember words as ["b", "A", "a"]\nShow run sort with words');
    expect(sorted.output).toEqual(['["A", "a", "b"]']);
  });
});
