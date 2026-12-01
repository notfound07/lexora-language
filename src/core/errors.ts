import type { SourceSpan } from './types.js';

export type ErrorCategory = 'IOError' | 'SyntaxError' | 'SemanticError' | 'RuntimeError';

export type ErrorCode =
  | 'LEX-IO-001'
  | 'LEX-IO-002'
  | 'LEX-IO-003'
  | 'LEX-IO-004'
  | 'LEX-SYN-001'
  | 'LEX-SYN-002'
  | 'LEX-SYN-003'
  | 'LEX-SYN-004'
  | 'LEX-SYN-005'
  | 'LEX-SYN-006'
  | 'LEX-SYN-007'
  | 'LEX-SYN-008'
  | 'LEX-SYN-009'
  | 'LEX-SYN-010'
  | 'LEX-SYN-011'
  | 'LEX-SEM-001'
  | 'LEX-SEM-002'
  | 'LEX-SEM-003'
  | 'LEX-SEM-004'
  | 'LEX-SEM-005'
  | 'LEX-SEM-006'
  | 'LEX-SEM-007'
  | 'LEX-SEM-008'
  | 'LEX-RUN-001'
  | 'LEX-RUN-002'
  | 'LEX-RUN-003'
  | 'LEX-RUN-004'
  | 'LEX-RUN-005'
  | 'LEX-RUN-006'
  | 'LEX-RUN-007'
  | 'LEX-RUN-008';

export interface LexoraErrorOptions {
  readonly category: ErrorCategory;
  readonly code: ErrorCode;
  readonly message: string;
  readonly span?: SourceSpan | undefined;
  readonly suggestion?: string | undefined;
  readonly sourceLine?: string | undefined;
}

/**
 * Base error class for all Lexora diagnostics.
 */
export class LexoraError extends Error {
  public readonly category: ErrorCategory;
  public readonly code: ErrorCode;
  public readonly span: SourceSpan | undefined;
  public readonly suggestion: string | undefined;
  public readonly sourceLine: string | undefined;

  constructor(options: LexoraErrorOptions) {
    super(options.message);
    this.name = options.category;
    this.category = options.category;
    this.code = options.code;
    this.span = options.span;
    this.suggestion = options.suggestion;
    this.sourceLine = options.sourceLine;
  }

  /**
   * Formats the error with location, source line highlight, and optional suggestion.
   */
  public format(getLine?: (line: number) => string | undefined): string {
    const locationPart = this.span
      ? ` ${this.span.filePath}:${this.span.start.line}:${this.span.start.column}`
      : '';
    const lines: string[] = [`[${this.category} ${this.code}]${locationPart}`, this.message];

    if (this.span) {
      const textLine = this.sourceLine ?? getLine?.(this.span.start.line);
      if (textLine !== undefined) {
        const lineNumStr = String(this.span.start.line);
        const gutter = ' '.repeat(lineNumStr.length);
        const colOffset = Math.max(0, this.span.start.column - 1);
        const padding = Array.from(textLine.slice(0, colOffset), (c) => (c === '\t' ? '\t' : ' ')).join('');
        const spanWidth =
          this.span.end.line === this.span.start.line
            ? Math.max(1, this.span.end.column - this.span.start.column)
            : Math.max(1, textLine.length - colOffset);
        lines.push(`  ${lineNumStr} | ${textLine}`);
        lines.push(`  ${gutter} | ${padding}${'^'.repeat(spanWidth)}`);
      }
    }

    if (this.suggestion) {
      lines.push(`Suggestion: ${this.suggestion}`);
    }

    return lines.join('\n');
  }
}

export class LexoraIOError extends LexoraError {
  constructor(
    code: Extract<ErrorCode, `LEX-IO-${string}`>,
    message: string,
    suggestion?: string,
    span?: SourceSpan
  ) {
    super({ category: 'IOError', code, message, suggestion, span });
  }
}

export class LexoraSyntaxError extends LexoraError {
  constructor(
    code: Extract<ErrorCode, `LEX-SYN-${string}`>,
    message: string,
    span?: SourceSpan,
    suggestion?: string,
    sourceLine?: string
  ) {
    super({ category: 'SyntaxError', code, message, span, suggestion, sourceLine });
  }
}

export class LexoraSemanticError extends LexoraError {
  constructor(
    code: Extract<ErrorCode, `LEX-SEM-${string}`>,
    message: string,
    span?: SourceSpan,
    suggestion?: string,
    sourceLine?: string
  ) {
    super({ category: 'SemanticError', code, message, span, suggestion, sourceLine });
  }
}

export class LexoraRuntimeError extends LexoraError {
  constructor(
    code: Extract<ErrorCode, `LEX-RUN-${string}`>,
    message: string,
    span?: SourceSpan,
    suggestion?: string,
    sourceLine?: string
  ) {
    super({ category: 'RuntimeError', code, message, span, suggestion, sourceLine });
  }
}
