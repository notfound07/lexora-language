export const LEXORA_VERSION = '0.9.0';
export const LEXORA_TAGLINE = 'Programming should speak your language.';
export const LEXORA_FILE_EXTENSION = '.lex';

/**
 * 1-based line and column location with 0-based character offset.
 */
export interface SourceLocation {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
}

/**
 * Span covering a token, phrase, AST node, or diagnostic in a source file.
 */
export interface SourceSpan {
  readonly filePath: string;
  readonly start: SourceLocation;
  readonly end: SourceLocation;
}

export function createLocation(line: number, column: number, offset: number): SourceLocation {
  return { line, column, offset };
}

export function createSpan(filePath: string, start: SourceLocation, end: SourceLocation): SourceSpan {
  return { filePath, start, end };
}

export function mergeSpans(first: SourceSpan, last: SourceSpan): SourceSpan {
  return {
    filePath: first.filePath,
    start: first.start,
    end: last.end
  };
}
