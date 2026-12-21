import type { SourceSpan } from './types.js';

export type ErrorCategory = 'IOError' | 'SyntaxError' | 'SemanticError' | 'RuntimeError';

export type ErrorCode =
  | 'LEX-IO-001'
  | 'LEX-IO-002'
  | 'LEX-IO-003'
  | 'LEX-IO-004'
  | 'LEX-IO-005'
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
  | 'LEX-SEM-009'
  | 'LEX-SEM-010'
  | 'LEX-SEM-011'
  | 'LEX-RUN-001'
  | 'LEX-RUN-002'
  | 'LEX-RUN-003'
  | 'LEX-RUN-004'
  | 'LEX-RUN-005'
  | 'LEX-RUN-006'
  | 'LEX-RUN-007'
  | 'LEX-RUN-008'
  | 'LEX-RUN-009';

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
  public readonly frames: { name:string; span:SourceSpan }[]=[];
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

    const suggestion = this.suggestion ?? ({
      'LEX-RUN-006': 'Check loop termination, range size and output volume. Try a smaller input first.',
      'LEX-IO-005': 'Use a relative .lex path inside the project and check the module root.',
      'LEX-SYN-009': 'Match each opening block to an End, starting with the innermost block.',
      'LEX-SEM-001': 'Check spelling and declare the variable in this scope before using it.'
    } as Partial<Record<ErrorCode,string>>)[this.code];
    if (suggestion) {
      lines.push(`Suggestion: ${suggestion}`);
    }

    for(const {name,span} of this.frames) lines.push('  at '+name+' ('+span.filePath+':'+span.start.line+':'+span.start.column+')');
    return lines.join('\n');
  }
}

export class LexoraIOError extends LexoraError {
  constructor(
    code: Extract<ErrorCode, `LEX-IO-${string}`>,
    message: string,
    suggestion?: string,
    span?: SourceSpan,
    sourceLine?: string
  ) {
    super({ category: 'IOError', code, message, suggestion, span, sourceLine });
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

/**
 * Returns an equivalent error instance with `sourceLine` populated from the matching
 * loaded file when missing (for example, cross-module semantic or runtime errors).
 */
export function attachErrorSourceLine(
  err: LexoraError,
  lookupLine: (filePath: string, lineNumber: number) => string | undefined
): LexoraError {
  if (err.sourceLine !== undefined || !err.span) {
    return err;
  }
  const sourceLine = lookupLine(err.span.filePath, err.span.start.line);
  if (sourceLine === undefined) {
    return err;
  }

  let cloned: LexoraError;
  if (err instanceof LexoraIOError) {
    cloned = new LexoraIOError(
      err.code as Extract<ErrorCode, `LEX-IO-${string}`>,
      err.message,
      err.suggestion,
      err.span,
      sourceLine
    );
  } else if (err instanceof LexoraSyntaxError) {
    cloned = new LexoraSyntaxError(
      err.code as Extract<ErrorCode, `LEX-SYN-${string}`>,
      err.message,
      err.span,
      err.suggestion,
      sourceLine
    );
  } else if (err instanceof LexoraSemanticError) {
    cloned = new LexoraSemanticError(
      err.code as Extract<ErrorCode, `LEX-SEM-${string}`>,
      err.message,
      err.span,
      err.suggestion,
      sourceLine
    );
  } else if (err instanceof LexoraRuntimeError) {
    cloned = new LexoraRuntimeError(
      err.code as Extract<ErrorCode, `LEX-RUN-${string}`>,
      err.message,
      err.span,
      err.suggestion,
      sourceLine
    );
  } else {
    return err;
  }

  if (err.stack !== undefined) {
    cloned.stack = err.stack;
  }
  cloned.frames.push(...err.frames);
  return cloned;
}
