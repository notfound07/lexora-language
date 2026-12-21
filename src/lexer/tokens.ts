import type { SourceSpan } from '../core/types.js';

export type TokenKind =
  | 'WORD'
  | 'POSSESSIVE_S'
  | 'INTEGER'
  | 'DECIMAL'
  | 'STRING'
  | 'PLUS'
  | 'MINUS'
  | 'STAR'
  | 'SLASH'
  | 'PERCENT'
  | 'EQ_EQ'
  | 'BANG_EQ'
  | 'GTE'
  | 'LTE'
  | 'GT'
  | 'LT'
  | 'EQUALS'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'LBRACE'
  | 'RBRACE'
  | 'COMMA'
  | 'DOT'
  | 'COLON'
  | 'TERMINATOR'
  | 'SEMICOLON';

export type StringInterpolationRawPart =
  | {
      readonly kind: 'text';
      readonly value: string;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'expr';
      readonly tokens: readonly Token[];
      readonly span: SourceSpan;
    };

export interface Token {
  readonly kind: TokenKind;
  readonly lexeme: string;
  readonly lower: string;
  readonly span: SourceSpan;
  readonly stringValue?: string;
  readonly numericValue?: number;
  readonly interpolationParts?: readonly StringInterpolationRawPart[];
}

export interface LexedLine {
  readonly lineNumber: number;
  readonly indent: number;
  readonly rawText: string;
  readonly tokens: readonly Token[];
}
