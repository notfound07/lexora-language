import { describe, expect, it } from 'vitest';
import { LexoraSyntaxError } from '../../src/core/errors.js';
import { createSourceFromText } from '../../src/core/source.js';
import { Lexer } from '../../src/lexer/lexer.js';

describe('lexer/Lexer', () => {
  const lexer = new Lexer();

  it('tokenizes words, integers, decimals, strings, operators, and strips comments', () => {
    const source = createSourceFromText(
      [
        '# Header comment',
        'Remember my name as "Rahul"',
        'Remember pi as 3.14 # inline comment',
        'Say "Color #fff\\nLine2"'
      ].join('\n'),
      'test.lex'
    );

    const lines = lexer.tokenize(source);
    expect(lines).toHaveLength(3);

    expect(lines[0]!.lineNumber).toBe(2);
    expect(lines[0]!.tokens.map((t) => [t.kind, t.lexeme])).toEqual([
      ['WORD', 'Remember'],
      ['WORD', 'my'],
      ['WORD', 'name'],
      ['WORD', 'as'],
      ['STRING', '"Rahul"']
    ]);
    expect(lines[0]!.tokens[4]!.stringValue).toBe('Rahul');

    expect(lines[1]!.tokens[3]!.kind).toBe('DECIMAL');
    expect(lines[1]!.tokens[3]!.numericValue).toBe(3.14);

    expect(lines[2]!.tokens[1]!.stringValue).toBe('Color #fff\nLine2');
  });

  it('distinguishes trailing sentence dot from decimal literals', () => {
    const source = createSourceFromText('Say 42.\nSay 3.5.', 'dots.lex');
    const lines = lexer.tokenize(source);
    expect(lines[0]!.tokens.map((t) => t.kind)).toEqual(['WORD', 'INTEGER', 'DOT']);
    expect(lines[1]!.tokens.map((t) => t.kind)).toEqual(['WORD', 'DECIMAL', 'DOT']);
  });

  it('tracks indentation and exact 1-based line and column locations', () => {
    const source = createSourceFromText('    Say "Hi"', 'indent.lex');
    const lines = lexer.tokenize(source);
    expect(lines[0]!.indent).toBe(4);
    expect(lines[0]!.tokens[0]!.span.start.line).toBe(1);
    expect(lines[0]!.tokens[0]!.span.start.column).toBe(5);
    expect(lines[0]!.tokens[1]!.span.start.column).toBe(9);
  });

  it('reports precise syntax errors for unterminated strings, bad escapes, and invalid numbers', () => {
    expect(() => lexer.tokenize(createSourceFromText('Say "unterminated'))).toThrowError(
      LexoraSyntaxError
    );
    try {
      lexer.tokenize(createSourceFromText('Say "bad\\q"'));
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-002');
      expect(syn.span?.start.column).toBe(9);
    }

    try {
      lexer.tokenize(createSourceFromText('Remember x as .5'));
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-004');
    }

    try {
      lexer.tokenize(createSourceFromText('Remember 123abc as 1'));
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-004');
    }

    try {
      lexer.tokenize(createSourceFromText('Say @'));
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-003');
    }
  });

  it('tokenizes interpolated strings with exact spans and leaves escaped \\${ and { } as literals', () => {
    const literal = lexer.tokenize(
      createSourceFromText('Say "Literal {ok} and \\${kept}"', 'lit.lex')
    );
    const litTok = literal[0]!.tokens[1]!;
    expect(litTok.interpolationParts).toBeUndefined();
    expect(litTok.stringValue).toBe('Literal {ok} and ${kept}');

    const interp = lexer.tokenize(
      createSourceFromText('Say "Hi ${score + 5}!"', 'interp.lex')
    );
    const tok = interp[0]!.tokens[1]!;
    expect(tok.stringValue).toBeUndefined();
    expect(tok.interpolationParts).toHaveLength(3);
    expect(tok.interpolationParts![0]).toMatchObject({ kind: 'text', value: 'Hi ' });
    expect(tok.interpolationParts![1]!.kind).toBe('expr');
    if (tok.interpolationParts![1]!.kind === 'expr') {
      expect(tok.interpolationParts![1]!.tokens.map((t) => [t.kind, t.span.start.column])).toEqual([
        ['WORD', 11],
        ['PLUS', 17],
        ['INTEGER', 19]
      ]);
    }
    expect(tok.interpolationParts![2]).toMatchObject({ kind: 'text', value: '!' });
  });

  it("distinguishes possessive 's tokens after words from single-quoted strings", () => {
    const possessive = lexer.tokenize(
      createSourceFromText("Say person's address's city", 'poss.lex')
    );
    expect(possessive[0]!.tokens.map((t) => [t.kind, t.lexeme])).toEqual([
      ['WORD', 'Say'],
      ['WORD', 'person'],
      ['POSSESSIVE_S', "'s"],
      ['WORD', 'address'],
      ['POSSESSIVE_S', "'s"],
      ['WORD', 'city']
    ]);

    const quoted = lexer.tokenize(createSourceFromText("Say 'single\\'s text'", 'str.lex'));
    expect(quoted[0]!.tokens.map((t) => t.kind)).toEqual(['WORD', 'STRING']);
    expect(quoted[0]!.tokens[1]!.stringValue).toBe("single's text");

    const interpPossessive = lexer.tokenize(
      createSourceFromText('Say "City: ${person\'s address\'s city}"', 'interp-poss.lex')
    );
    const interpTok = interpPossessive[0]!.tokens[1]!;
    expect(interpTok.interpolationParts).toHaveLength(2);
    const exprPart = interpTok.interpolationParts![1]!;
    expect(exprPart.kind).toBe('expr');
    if (exprPart.kind === 'expr') {
      expect(exprPart.tokens.map((t) => t.kind)).toEqual([
        'WORD',
        'POSSESSIVE_S',
        'WORD',
        'POSSESSIVE_S',
        'WORD'
      ]);
    }
  });
});
