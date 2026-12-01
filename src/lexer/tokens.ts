import type { SourceSpan } from '../core/types.js';

export type TokenKind =
  | 'WORD'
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
  | 'SEMICOLON';

export interface Token {
  readonly kind: TokenKind;
  readonly lexeme: string;
  readonly lower: string;
  readonly span: SourceSpan;
  readonly stringValue?: string;
  readonly numericValue?: number;
}

export interface LexedLine {
  readonly lineNumber: number;
  readonly indent: number;
  readonly rawText: string;
  readonly tokens: readonly Token[];
}
