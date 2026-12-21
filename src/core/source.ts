import * as fs from 'node:fs';
import * as path from 'node:path';
import { LexoraIOError } from './errors.js';
import { LEXORA_FILE_EXTENSION } from './types.js';

export interface ReadSourceOptions {
  readonly requireExtension?: boolean;
}

/**
 * Immutable representation of a Lexora source file with normalized LF line endings.
 */
export class SourceFile {
  public readonly filePath: string;
  public readonly rawContent: string;
  public readonly content: string;
  public readonly lines: readonly string[];

  constructor(filePath: string, rawContent: string) {
    this.filePath = filePath;
    this.rawContent = rawContent;
    this.content = normalizeSourceText(rawContent);
    this.lines = this.content.split('\n');
  }

  /**
   * Returns a 1-based line from the source, or undefined if out of range.
   */
  public getLine(lineNumber: number): string | undefined {
    if (lineNumber < 1 || lineNumber > this.lines.length) {
      return undefined;
    }
    return this.lines[lineNumber - 1];
  }

  public get lineCount(): number {
    return this.lines.length;
  }
}

/**
 * Strips UTF-8 BOM and normalizes CRLF/CR line endings to LF across platforms.
 */
export function normalizeSourceText(rawText: string): string {
  const withoutBom = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  return withoutBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function createSourceFromText(text: string, filePath = '<inline>'): SourceFile {
  return new SourceFile(filePath, text);
}

/**
 * Reads a .lex source file synchronously with cross-platform validation and structured IO errors.
 */
export function readSourceFileSync(
  inputPath: string,
  options: ReadSourceOptions = {}
): SourceFile {
  const requireExtension = options.requireExtension ?? true;
  const resolvedPath = path.resolve(inputPath);

  if (requireExtension && path.extname(resolvedPath).toLowerCase() !== LEXORA_FILE_EXTENSION) {
    throw new LexoraIOError(
      'LEX-IO-003',
      `Invalid file extension for '${inputPath}'. Lexora programs must end with '${LEXORA_FILE_EXTENSION}'.`,
      `Rename the file to end with '${LEXORA_FILE_EXTENSION}' (for example: 'program.lex').`
    );
  }

  let fd: number | undefined;
  try {
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);
    try {
      fd = fs.openSync(resolvedPath, flags);
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === 'EISDIR') {
        throw new LexoraIOError(
          'LEX-IO-002',
          `Path '${inputPath}' is not a regular file.`,
          `Provide a path to a '${LEXORA_FILE_EXTENSION}' source file.`
        );
      }
      if (nodeErr.code === 'ENOENT') {
        throw new LexoraIOError(
          'LEX-IO-001',
          `Source file not found: '${inputPath}'.`,
          'Verify the file path and ensure the .lex file exists.'
        );
      }
      throw new LexoraIOError(
        'LEX-IO-002',
        `Unable to access source file '${inputPath}': ${nodeErr.message}`,
        'Check file permissions and try again.'
      );
    }

    const stats = fs.fstatSync(fd);
    if (!stats.isFile()) {
      throw new LexoraIOError(
        'LEX-IO-002',
        `Path '${inputPath}' is not a regular file.`,
        `Provide a path to a '${LEXORA_FILE_EXTENSION}' source file.`
      );
    }

    if(stats.size>16*1024*1024)throw new LexoraIOError('LEX-IO-005','Source file exceeds 16 MiB.');
    const content = fs.readFileSync(fd, 'utf8');
    return new SourceFile(inputPath, content);
  } catch (err: unknown) {
    if (err instanceof LexoraIOError) {
      throw err;
    }
    const nodeErr = err as NodeJS.ErrnoException;
    throw new LexoraIOError(
      'LEX-IO-002',
      `Failed to read source file '${inputPath}': ${nodeErr.message}`,
      'Ensure the file is UTF-8 encoded and readable.'
    );
  } finally {
    if (fd !== undefined) {
      fs.closeSync(fd);
    }
  }
}
