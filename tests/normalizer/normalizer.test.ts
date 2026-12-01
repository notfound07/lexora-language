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

  it('provides helpful syntax suggestions for unsupported phrases and "=" usage', () => {
    expect(() => normalizeText('While x < 10')).toThrowError(LexoraSyntaxError);
    try {
      normalizeText('While x < 10');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-005');
      expect(syn.suggestion).toContain('Repeat');
    }

    try {
      normalizeText('my age = 25');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-011');
      expect(syn.suggestion).toContain('Remember');
    }
  });
});
