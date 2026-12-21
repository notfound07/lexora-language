import { describe, expect, it } from 'vitest';
import { LexoraSyntaxError } from '../../src/core/errors.js';
import { createSourceFromText } from '../../src/core/source.js';
import { Lexer } from '../../src/lexer/lexer.js';
import { SentenceNormalizer } from '../../src/normalizer/normalizer.js';

describe('normalizer/SentenceNormalizer', () => {
  const lexer = new Lexer();
  const normalizer = new SentenceNormalizer();

  function normalizeText(text: string) {
    return normalizer.normalize(lexer.tokenize(createSourceFromText(text, 'norm.lex')));
  }

  it('normalizes equivalent statement and operator phrases regardless of case or extra spaces', () => {
    const lines = normalizeText(
      [
        '  TELL   ME   "Welcome" . ',
        'IF   my age   IS   AT   LEAST   18 :',
        '    PRINT  "Adult"',
        'END   IF'
      ].join('\n')
    );

    expect(lines.map((l) => l.intent)).toEqual(['OUTPUT', 'IF_START', 'OUTPUT', 'END_IF']);
    expect(lines[1]!.tokens[0]).toMatchObject({ kind: 'RAW', token: { lexeme: 'my' } });
    expect(lines[1]!.tokens[1]).toMatchObject({ kind: 'RAW', token: { lexeme: 'age' } });
    expect(lines[1]!.tokens[2]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_GTE' });
  });

  it('never normalizes string contents or user identifier names/casings', () => {
    const lines = normalizeText(
      [
        'Remember Display Name as "Tell me is at least 18"',
        'Set User Score to Display Name'
      ].join('\n')
    );

    expect(lines[0]!.intent).toBe('DECLARE_VAR');
    expect(lines[0]!.tokens[0]).toMatchObject({ kind: 'RAW', token: { lexeme: 'Display' } });
    expect(lines[0]!.tokens[1]).toMatchObject({ kind: 'RAW', token: { lexeme: 'Name' } });
    expect(lines[0]!.tokens[2]).toMatchObject({ kind: 'RAW', token: { lexeme: 'as' } });
    expect(lines[0]!.tokens[3]).toMatchObject({
      kind: 'RAW',
      token: { stringValue: 'Tell me is at least 18' }
    });

    expect(lines[1]!.intent).toBe('ASSIGN_VAR');
    expect(lines[1]!.tokens[0]).toMatchObject({ kind: 'RAW', token: { lexeme: 'User' } });
    expect(lines[1]!.tokens[1]).toMatchObject({ kind: 'RAW', token: { lexeme: 'Score' } });
    expect(lines[1]!.tokens[3]).toMatchObject({ kind: 'RAW', token: { lexeme: 'Display' } });
    expect(lines[1]!.tokens[4]).toMatchObject({ kind: 'RAW', token: { lexeme: 'Name' } });
  });

  it('keeps function call names in expressions raw up to with/operators', () => {
    const lines = normalizeText(
      'Remember total as the result of running add Numbers with 5, 10'
    );
    const exprTokens = lines[0]!.tokens.slice(2);
    expect(exprTokens[0]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'CALL_EXPR' });
    expect(exprTokens[1]).toMatchObject({ kind: 'RAW', token: { lexeme: 'add' } });
    expect(exprTokens[2]).toMatchObject({ kind: 'RAW', token: { lexeme: 'Numbers' } });
    expect(exprTokens[3]).toMatchObject({ kind: 'RAW', token: { lexeme: 'with' } });

    const callPlus = normalizeText('Say run get count plus 1');
    expect(callPlus[0]!.tokens.map((t) => t.kind)).toEqual([
      'EXPR_PHRASE',
      'RAW',
      'RAW',
      'EXPR_PHRASE',
      'RAW'
    ]);
  });

  it('normalizes While, Until, and standalone End statements cleanly', () => {
    const lines = normalizeText(
      [
        'WHILE counter is less than 10 :',
        '    Say counter',
        'End',
        'UNTIL counter equals 0',
        '    Say counter',
        'End until'
      ].join('\n')
    );

    expect(lines.map((l) => l.intent)).toEqual([
      'WHILE_START',
      'OUTPUT',
      'END_BLOCK',
      'UNTIL_START',
      'OUTPUT',
      'END_UNTIL'
    ]);
    expect(lines[0]!.tokens[1]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_LT' });
    expect(lines[3]!.tokens[1]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_EQ' });
  });

  it('provides helpful syntax suggestions for unsupported phrases and malformed assignments', () => {
    expect(() => normalizeText('Try\nSay 1')).toThrowError(LexoraSyntaxError);
    try {
      normalizeText('Try\nSay 1');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-005');
      expect(syn.suggestion).toContain('V0.3');
    }

    try {
      normalizeText('= 25');
      expect.fail('Expected a missing variable name error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-011');
      expect(syn.suggestion).toContain('Remember');
    }
  });

  it('keeps the short binding separator raw and normalizes comparisons only in the value', () => {
    const lines = normalizeText('my age = 25\nadult IS my age is at least 18\nSay my age is 25');
    expect(lines.map((line) => line.intent)).toEqual(['SHORT_BINDING', 'SHORT_BINDING', 'OUTPUT']);
    expect(lines[0]!.tokens[2]).toMatchObject({ kind: 'RAW', token: { kind: 'EQUALS' } });
    expect(lines[1]!.tokens[1]).toMatchObject({ kind: 'RAW', token: { lexeme: 'IS' } });
    expect(lines[1]!.tokens[4]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_GTE' });
    expect(lines[2]!.tokens[2]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_EQ' });
  });

  it('folds multi-line expressions while preserving physical lineTexts and token spans', () => {
    const lines = normalizeText(
      [
        'Set total to 10 +',
        '    # intermediate note',
        '    20 +',
        '    30'
      ].join('\n')
    );

    expect(lines).toHaveLength(1);
    const logical = lines[0]!;
    expect(logical.lineNumber).toBe(1);
    expect(logical.intent).toBe('ASSIGN_VAR');
    expect(logical.tokens.map((t) => (t.kind === 'RAW' ? t.token.lexeme : t.canonical))).toEqual([
      'total',
      'to',
      '10',
      '+',
      '20',
      '+',
      '30'
    ]);
    expect(logical.tokens[4]!.span.start.line).toBe(3);
    expect(logical.tokens[6]!.span.start.line).toBe(4);
    expect(logical.lineTexts?.get(1)).toBe('Set total to 10 +');
    expect(logical.lineTexts?.get(3)).toBe('    20 +');
    expect(logical.lineTexts?.get(4)).toBe('    30');
  });

  it('normalizes multi-word expression phrases split across continuation lines', () => {
    const lines = normalizeText(['If total is', '    greater than 50', 'End'].join('\n'));
    expect(lines).toHaveLength(2);
    expect(lines[0]!.intent).toBe('IF_START');
    expect(lines[0]!.tokens[1]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_GT' });
    expect(lines[0]!.tokens[2]).toMatchObject({ kind: 'RAW', token: { numericValue: 50 } });
  });

  it('keeps independent statements, Repeat ... times headers, and bare Return separate', () => {
    const separated = normalizeText(
      [
        'Return',
        'Say "after"',
        'Repeat 3 times',
        '    Say "tick"',
        'End repeat',
        'If true',
        '    Remember missing as',
        'End'
      ].join('\n')
    );

    expect(separated.map((l) => l.intent)).toEqual([
      'RETURN',
      'OUTPUT',
      'REPEAT_START',
      'OUTPUT',
      'END_REPEAT',
      'IF_START',
      'DECLARE_VAR',
      'END_BLOCK'
    ]);
    expect(separated[0]!.tokens).toEqual([]);
    expect(separated[2]!.tokens).toHaveLength(2);
    expect(separated[6]!.tokens).toHaveLength(2);
  });

  it('reports unclosed parentheses or brackets at the opening delimiter span', () => {
    try {
      normalizeText(['Set result to (5 +', '    10'].join('\n'));
      expect.fail('Expected unclosed paren error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(1);
      expect(syn.span?.start.column).toBe(15);
      expect(syn.format()).toContain('1 | Set result to (5 +');
    }

    try {
      normalizeText(['Remember items as [', '    1,', '    2'].join('\n'));
      expect.fail('Expected unclosed bracket error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(1);
      expect(syn.span?.start.column).toBe(19);
    }
  });

  it('normalizes expression phrases inside interpolated strings while leaving text parts raw', () => {
    const lines = normalizeText('Say "Valid: ${x is at least 10}"');
    expect(lines).toHaveLength(1);
    const interpTok = lines[0]!.tokens[0]!;
    expect(interpTok.kind).toBe('INTERPOLATED_STRING');
    if (interpTok.kind === 'INTERPOLATED_STRING') {
      expect(interpTok.parts).toHaveLength(2);
      expect(interpTok.parts[0]).toMatchObject({ kind: 'text', value: 'Valid: ' });
      const exprPart = interpTok.parts[1]!;
      expect(exprPart.kind).toBe('expr');
      if (exprPart.kind === 'expr') {
        expect(exprPart.tokens.map((t) => t.kind)).toEqual(['RAW', 'EXPR_PHRASE', 'RAW']);
        expect(exprPart.tokens[1]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_GTE' });
      }
    }
  });

  it('folds multi-line dictionary literals, rejects unclosed braces, and normalizes dictionary phrases', () => {
    const folded = normalizeText(
      [
        'Remember user as {',
        '    name: "Rahul",',
        '    meta: { role: "dev" }',
        '}',
        'Say user has key "name"',
        'Say the keys of an empty dictionary'
      ].join('\n')
    );

    expect(folded).toHaveLength(3);
    expect(folded[0]!.intent).toBe('DECLARE_VAR');
    expect(folded[0]!.lineTexts?.get(4)).toBe('}');
    expect(folded[1]!.tokens[1]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'OP_HAS_KEY' });
    expect(folded[2]!.tokens[0]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'KEYS_OF' });
    expect(folded[2]!.tokens[1]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'EMPTY_DICT' });

    try {
      normalizeText(['Remember bad as {', '    name: "Rahul"'].join('\n'));
      expect.fail('Expected unclosed brace error');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.span?.start.line).toBe(1);
      expect(syn.message).toContain('{');
    }
  });

  it('normalizes function default expressions, optional called/with syntax, and named call continuations', () => {
    const lines = normalizeText(
      [
        'Define function greet with name,',
        '    greeting = "Hello",',
        '    excited = false or true',
        '    Say "body"',
        'End',
        'Run greet with name:',
        '    "Rahul",',
        '    excited: true'
      ].join('\n')
    );

    expect(lines.map((l) => l.intent)).toEqual(['FUNC_DECL', 'OUTPUT', 'END_BLOCK', 'CALL_STMT']);
    const declTokens = lines[0]!.tokens;
    // Expression phrases in default values should normalize while `=` and `,` stay raw
    expect(declTokens.some((t) => t.kind === 'EXPR_PHRASE' && t.phraseKind === 'OP_OR')).toBe(true);
    expect(declTokens.some((t) => t.kind === 'EXPR_PHRASE' && t.phraseKind === 'BOOL_TRUE')).toBe(
      true
    );

    const callTokens = lines[3]!.tokens;
    expect(callTokens[0]).toMatchObject({ kind: 'RAW', token: { lexeme: 'greet' } });
    expect(callTokens[2]).toMatchObject({ kind: 'RAW', token: { lexeme: 'name' } });
    expect(callTokens[3]).toMatchObject({ kind: 'RAW', token: { kind: 'COLON' } });
    expect(callTokens[4]).toMatchObject({ kind: 'RAW', token: { stringValue: 'Rahul' } });
    expect(callTokens[8]).toMatchObject({ kind: 'EXPR_PHRASE', phraseKind: 'BOOL_TRUE' });
  });

  it('normalizes Import statements and preserves qualified possessive call names', () => {
    const lines = normalizeText(
      [
        'Import math from "math.lex"',
        'Run math\'s calculate with 10, 20',
        'Say run math\'s calculate with 10, 20'
      ].join('\n')
    );

    expect(lines.map((l) => l.intent)).toEqual(['IMPORT', 'CALL_STMT', 'OUTPUT']);
    expect(lines[0]!.tokens.map((t) => (t.kind === 'RAW' ? t.token.lexeme : t.canonical))).toEqual([
      'math',
      'from',
      '"math.lex"'
    ]);
    expect(lines[2]!.tokens.slice(0, 5)).toMatchObject([
      { kind: 'EXPR_PHRASE', phraseKind: 'CALL_EXPR' },
      { kind: 'RAW', token: { lexeme: 'math' } },
      { kind: 'RAW', token: { kind: 'POSSESSIVE_S' } },
      { kind: 'RAW', token: { lexeme: 'calculate' } },
      { kind: 'RAW', token: { lexeme: 'with' } }
    ]);
  });
});
