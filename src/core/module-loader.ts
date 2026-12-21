import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ImportStatement, Program } from '../ast/nodes.js';
import { Lexer } from '../lexer/lexer.js';
import { SentenceNormalizer } from '../normalizer/normalizer.js';
import { Parser } from '../parser/parser.js';
import { OperationRegistry } from '../runtime/registry.js';
import {
  SemanticAnalyzer,
  type ImportedModuleExports
} from '../semantic/analyzer.js';
import { attachErrorSourceLine, LexoraError, LexoraIOError, LexoraSyntaxError, LexoraSemanticError } from './errors.js';
import { createSourceFromText, normalizeSourceText, SourceFile } from './source.js';
import { LEXORA_FILE_EXTENSION, type SourceSpan } from './types.js';

export interface ResolvedModuleTarget {
  readonly canonicalPath: string;
  readonly displayPath: string;
}

export interface ModuleResolver {
  readonly rootDir: string;
  resolveEntry(source: SourceFile): ResolvedModuleTarget;
  resolveImport(
    fromCanonicalPath: string,
    rawImportPath: string,
    pathSpan: SourceSpan,
    sourceLine?: string
  ): ResolvedModuleTarget;
  readSource(canonicalPath: string, displayPath: string): SourceFile;
}

export interface ResolvedImportEdge {
  readonly statement: ImportStatement;
  readonly targetCanonicalPath: string;
}

export interface LoadedModule {
  readonly canonicalPath: string;
  readonly displayPath: string;
  readonly source: SourceFile;
  readonly program: Program;
  readonly imports: readonly ResolvedImportEdge[];
  readonly exports: ImportedModuleExports;
}

export interface ModuleGraph {
  readonly entryCanonicalPath: string;
  readonly modulesByCanonicalPath: ReadonlyMap<string, LoadedModule>;
  readonly initializationOrder: readonly string[];
  readonly sourcesByFilePath: ReadonlyMap<string, SourceFile>;
}

export interface ModuleLoaderOptions {
  readonly registry: OperationRegistry;
  readonly rootDir?: string | undefined;
  readonly resolver?: ModuleResolver | undefined;
}

function realpathNative(targetPath: string): string {
  return fs.realpathSync.native ? fs.realpathSync.native(targetPath) : fs.realpathSync(targetPath);
}

/**
 * Checks strict directory containment using normalized relative paths rather than
 * string prefixes (so `/proj-evil/a.lex` cannot match `/proj`).
 */
export function isContainedWithinRoot(
  rootDir: string,
  candidatePath: string,
  allowExactRoot = false
): boolean {
  const rel = path.relative(rootDir, candidatePath);
  if (rel === '') {
    return allowExactRoot;
  }
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function hasUnsafePathSyntax(rawPath: string): boolean {
  if (rawPath.trim() === '' || rawPath.includes('\0')) {
    return true;
  }
  if (
    rawPath.startsWith('/') ||
    rawPath.startsWith('\\') ||
    /^[A-Za-z]:/.test(rawPath) ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawPath)
  ) {
    return true;
  }
  return path.isAbsolute(rawPath) || path.win32.isAbsolute(rawPath);
}

/**
 * Sandboxed filesystem module resolver restricting all imports relative to the
 * importing file and contained within the canonical entry/project root directory.
 */
export class FileSystemModuleResolver implements ModuleResolver {
  private readonly isInlineWithoutRoot: boolean;
  private readonly explicitRootDir: string | undefined;
  private readonly entryFilePath: string;
  private cachedRootDir: string | undefined;
  private readonly verifiedContents = new Map<string, string>();

  constructor(entrySource: SourceFile, explicitRootDir?: string) {
    this.explicitRootDir = explicitRootDir;
    this.entryFilePath = entrySource.filePath;
    if (entrySource.filePath === '<inline>' && explicitRootDir === undefined) {
      this.isInlineWithoutRoot = true;
      this.cachedRootDir = '<inline>';
      return;
    }

    this.isInlineWithoutRoot = false;
    if (explicitRootDir !== undefined) {
      this.ensureRootDir();
    }
  }

  public get rootDir(): string {
    if (this.isInlineWithoutRoot) {
      return '<inline>';
    }
    return this.ensureRootDir();
  }

  private ensureRootDir(): string {
    if (this.cachedRootDir !== undefined) {
      return this.cachedRootDir;
    }

    const logicalRoot = path.resolve(
      this.explicitRootDir ?? path.dirname(path.resolve(this.entryFilePath))
    );

    let rootStats: fs.Stats;
    try {
      rootStats = fs.statSync(logicalRoot);
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      throw new LexoraIOError(
        'LEX-IO-005',
        `Permitted module root directory not accessible: '${logicalRoot}' (${nodeErr.message}).`,
        'Ensure the entry program directory exists and is readable.'
      );
    }
    if (!rootStats.isDirectory()) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Module root '${logicalRoot}' is not a directory.`,
        'Set moduleRootDir to a valid directory.'
      );
    }

    this.cachedRootDir = realpathNative(logicalRoot);
    return this.cachedRootDir;
  }

  public resolveEntry(source: SourceFile): ResolvedModuleTarget {
    if (this.isInlineWithoutRoot) {
      return { canonicalPath: '<inline>', displayPath: '<inline>' };
    }

    const resolvedEntry = path.resolve(source.filePath);
    let canonicalEntry: string;
    if (fs.existsSync(resolvedEntry)) {
      canonicalEntry = realpathNative(resolvedEntry);
    } else {
      const parentDir = path.dirname(resolvedEntry);
      if (fs.existsSync(parentDir)) {
        canonicalEntry = path.join(realpathNative(parentDir), path.basename(resolvedEntry));
      } else {
        canonicalEntry = resolvedEntry;
      }
    }

    if (this.explicitRootDir !== undefined && !isContainedWithinRoot(this.ensureRootDir(), canonicalEntry)) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Entry file '${source.filePath}' resides outside permitted module root '${this.ensureRootDir()}'.`,
        'Place the entry program inside the permitted module root directory.'
      );
    }

    return {
      canonicalPath: canonicalEntry,
      displayPath: source.filePath
    };
  }

  public resolveImport(
    fromCanonicalPath: string,
    rawImportPath: string,
    pathSpan: SourceSpan,
    sourceLine?: string
  ): ResolvedModuleTarget {
    if (this.isInlineWithoutRoot) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Cannot import relative module '${rawImportPath}' from an inline source without a file path.`,
        'Save the program as a .lex file or pass moduleRootDir / a custom moduleResolver.',
        pathSpan,
        sourceLine
      );
    }

    if (rawImportPath.trim() === '' || rawImportPath.includes('\0')) {
      throw new LexoraIOError(
        'LEX-IO-005',
        'Invalid empty or malformed module import path.',
        'Provide a non-empty relative path ending in .lex (for example: "math.lex").',
        pathSpan,
        sourceLine
      );
    }

    if (hasUnsafePathSyntax(rawImportPath)) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Unsafe or non-relative import path '${rawImportPath}'.`,
        'Use a relative path within the project directory (for example: "math.lex" or "utils/math.lex").',
        pathSpan,
        sourceLine
      );
    }

    const rootDir = this.ensureRootDir();
    const normalizedRel = rawImportPath.replace(/\\/g, '/');
    const fromDir = path.dirname(fromCanonicalPath);
    const logicalTarget = path.resolve(fromDir, normalizedRel);

    // Check directory escape lexically before touching disk so `../nonexistent.lex` is caught cleanly.
    if (path.relative(rootDir, logicalTarget) === '') {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Import path '${rawImportPath}' must point to a regular '${LEXORA_FILE_EXTENSION}' file, not the module root directory.`,
        `Specify a '${LEXORA_FILE_EXTENSION}' file path (for example: "math.lex").`,
        pathSpan,
        sourceLine
      );
    }
    if (!isContainedWithinRoot(rootDir, logicalTarget)) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Import path '${rawImportPath}' traverses outside the permitted module root directory.`,
        'Keep imported modules inside the project root directory.',
        pathSpan,
        sourceLine
      );
    }

    if (path.extname(logicalTarget).toLowerCase() !== LEXORA_FILE_EXTENSION) {
      throw new LexoraIOError(
        'LEX-IO-003',
        `Invalid module extension in '${rawImportPath}'. Imported modules must end with '${LEXORA_FILE_EXTENSION}'.`,
        `Reference a '${LEXORA_FILE_EXTENSION}' module file (for example: "math.lex").`,
        pathSpan,
        sourceLine
      );
    }

    let lstat: fs.Stats;
    try {
      lstat = fs.lstatSync(logicalTarget);
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === 'ENOENT') {
        throw new LexoraIOError(
          'LEX-IO-001',
          `Imported module not found: '${rawImportPath}'.`,
          'Check the relative path and ensure the .lex module file exists.',
          pathSpan,
          sourceLine
        );
      }
      throw new LexoraIOError(
        'LEX-IO-002',
        `Unable to access imported module '${rawImportPath}': ${nodeErr.message}.`,
        'Check filesystem permissions and try again.',
        pathSpan,
        sourceLine
      );
    }

    let realTarget: string;
    try {
      realTarget = realpathNative(logicalTarget);
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (lstat.isSymbolicLink() || nodeErr.code === 'ENOENT') {
        throw new LexoraIOError(
          'LEX-IO-005',
          `Import path '${rawImportPath}' points to a broken or unresolvable symlink.`,
          'Ensure symlinks inside the project resolve to an existing .lex file inside the root directory.',
          pathSpan,
          sourceLine
        );
      }
      throw new LexoraIOError(
        'LEX-IO-002',
        `Unable to resolve imported module '${rawImportPath}': ${nodeErr.message}.`,
        undefined,
        pathSpan,
        sourceLine
      );
    }

    if (!isContainedWithinRoot(rootDir, realTarget)) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Import path '${rawImportPath}' resolves via symlink outside the permitted module root directory.`,
        'Do not link modules outside the project root directory.',
        pathSpan,
        sourceLine
      );
    }

    if (path.extname(realTarget).toLowerCase() !== LEXORA_FILE_EXTENSION) {
      throw new LexoraIOError(
        'LEX-IO-003',
        `Resolved target of '${rawImportPath}' does not have the required '${LEXORA_FILE_EXTENSION}' extension.`,
        `Point imports only to '${LEXORA_FILE_EXTENSION}' files.`,
        pathSpan,
        sourceLine
      );
    }

    // Open and read immediately via fd (`O_NOFOLLOW` + `fstat` + inode check) to eliminate post-resolve TOCTOU.
    if (!this.verifiedContents.has(realTarget)) {
      const content = this.openVerifyAndRead(realTarget, rawImportPath, rootDir, pathSpan, sourceLine);
      this.verifiedContents.set(realTarget, content);
    }

    const displayRel = path.relative(rootDir, realTarget);
    return {
      canonicalPath: realTarget,
      displayPath: displayRel || rawImportPath
    };
  }

  public readSource(canonicalPath: string, displayPath: string): SourceFile {
    const cached = this.verifiedContents.get(canonicalPath);
    if (cached !== undefined) {
      return new SourceFile(displayPath, cached);
    }

    const rootDir = this.ensureRootDir();
    if (!isContainedWithinRoot(rootDir, canonicalPath)) {
      throw new LexoraIOError(
        'LEX-IO-005',
        `Module path '${displayPath}' lies outside the permitted module root directory.`,
        'Keep imported modules inside the project root directory.'
      );
    }
    if (path.extname(canonicalPath).toLowerCase() !== LEXORA_FILE_EXTENSION) {
      throw new LexoraIOError(
        'LEX-IO-003',
        `Invalid module extension for '${displayPath}'. Imported modules must end with '${LEXORA_FILE_EXTENSION}'.`
      );
    }

    const content = this.openVerifyAndRead(canonicalPath, displayPath, rootDir);
    this.verifiedContents.set(canonicalPath, content);
    return new SourceFile(displayPath, content);
  }

  private openVerifyAndRead(
    realTarget: string,
    displayLabel: string,
    rootDir: string,
    pathSpan?: SourceSpan,
    sourceLine?: string
  ): string {
    const flags =
      fs.constants.O_RDONLY |
      (fs.constants.O_NOFOLLOW ?? 0) |
      (fs.constants.O_NONBLOCK ?? 0);
    let fd: number | undefined;

    try {
      try {
        fd = fs.openSync(realTarget, flags);
      } catch (err: unknown) {
        const nodeErr = err as NodeJS.ErrnoException;
        if (nodeErr.code === 'ELOOP') {
          throw new LexoraIOError(
            'LEX-IO-005',
            `Import path '${displayLabel}' changed to a symlink during verification.`,
            'Do not modify or swap module files with symlinks during execution.',
            pathSpan,
            sourceLine
          );
        }
        if (nodeErr.code === 'EISDIR') {
          throw new LexoraIOError(
            'LEX-IO-005',
            `Import path '${displayLabel}' must point to a regular '${LEXORA_FILE_EXTENSION}' file, not a directory.`,
            `Provide a path to a regular '${LEXORA_FILE_EXTENSION}' file.`,
            pathSpan,
            sourceLine
          );
        }
        if (nodeErr.code === 'ENOENT') {
          throw new LexoraIOError(
            'LEX-IO-001',
            `Imported module not found: '${displayLabel}'.`,
            'Check the relative path and ensure the .lex module file exists.',
            pathSpan,
            sourceLine
          );
        }
        throw new LexoraIOError(
          'LEX-IO-002',
          `Unable to read imported module '${displayLabel}': ${nodeErr.message}.`,
          'Check file permissions and ensure the target is a readable file.',
          pathSpan,
          sourceLine
        );
      }

      const fdStat = fs.fstatSync(fd);
      if (!fdStat.isFile()) {
        throw new LexoraIOError(
          'LEX-IO-005',
          `Import path '${displayLabel}' must point to a regular '${LEXORA_FILE_EXTENSION}' file, not a directory or special file.`,
          `Provide a path to a regular '${LEXORA_FILE_EXTENSION}' file.`,
          pathSpan,
          sourceLine
        );
      }

      let postOpenReal: string;
      let postLstat: fs.Stats;
      try {
        postOpenReal = realpathNative(realTarget);
        postLstat = fs.lstatSync(postOpenReal);
      } catch (err: unknown) {
        const nodeErr = err as NodeJS.ErrnoException;
        throw new LexoraIOError(
          'LEX-IO-002',
          `Unable to re-verify module '${displayLabel}': ${nodeErr.message}.`,
          undefined,
          pathSpan,
          sourceLine
        );
      }

      if (
        postOpenReal !== realTarget ||
        !isContainedWithinRoot(rootDir, postOpenReal) ||
        postLstat.isSymbolicLink() ||
        !postLstat.isFile() ||
        (fdStat.ino !== 0 && (postLstat.ino !== fdStat.ino || postLstat.dev !== fdStat.dev))
      ) {
        throw new LexoraIOError(
          'LEX-IO-005',
          `Import path '${displayLabel}' changed or escaped root concurrently during verification.`,
          'Retry without modifying imported module paths concurrently.',
          pathSpan,
          sourceLine
        );
      }

      if(fdStat.size>16*1024*1024)throw new LexoraIOError('LEX-IO-005','Imported file exceeds 16 MiB.');
      return normalizeSourceText(fs.readFileSync(fd, 'utf8'));
    } finally {
      if (fd !== undefined) {
        fs.closeSync(fd);
      }
    }
  }
}

/**
 * Loads, caches, cycle-checks, and semantically validates an entry Lexora program
 * together with its transitive relative `.lex` module dependency graph.
 */
export class ModuleLoader {
  private readonly lexer = new Lexer();
  private readonly normalizer = new SentenceNormalizer();
  private readonly parser = new Parser();

  public loadGraph(entrySource: SourceFile, options: ModuleLoaderOptions): ModuleGraph {
    const resolver =
      options.resolver ?? new FileSystemModuleResolver(entrySource, options.rootDir);
    const analyzer = new SemanticAnalyzer(options.registry.listSignatures());

    const modulesByCanonicalPath = new Map<string, LoadedModule>();
    const sourcesByFilePath = new Map<string, SourceFile>();
    const activeStack: string[] = [];
    const activeDisplayStack: string[] = [];
    const initializationOrder: string[] = [];
    let characters = 0;

    const loadRecursive = (
      canonicalPath: string,
      displayPath: string,
      preloadedSource?: SourceFile
    ): LoadedModule => {
      const existing = modulesByCanonicalPath.get(canonicalPath);
      if (existing) {
        return existing;
      }

      if (activeStack.length >= 64 || modulesByCanonicalPath.size + activeStack.length >= 512) {
        throw new LexoraIOError('LEX-IO-005','Import graph exceeds 64 levels or 512 files.');
      }
      const source = preloadedSource ?? resolver.readSource(canonicalPath, displayPath);
      characters += source.content.length;
      if (characters > 16 * 1024 * 1024) {
        throw new LexoraIOError('LEX-IO-005', 'The project exceeds the 16 million character source budget.');
      }
      sourcesByFilePath.set(source.filePath, source);

      activeStack.push(canonicalPath);
      activeDisplayStack.push(displayPath);

      try {
        const lexed = this.lexer.tokenize(source);
        const normalized = this.normalizer.normalize(lexed);
        const program = this.parser.parse(normalized, source.filePath);

        const edges: ResolvedImportEdge[] = [];
        const importedByAlias = new Map<string, ImportedModuleExports>();

        for (const stmt of program.statements) {
          if (stmt.kind !== 'ImportStatement') {
            continue;
          }

          if (importedByAlias.has(stmt.alias)) {
            throw new LexoraSemanticError(
              'LEX-SEM-011',
              `Duplicate module import alias '${stmt.alias}' in '${displayPath}'.`,
              stmt.aliasSpan,
              `Use a unique alias for each 'Import <alias> from "..."' statement.`,
              source.getLine(stmt.aliasSpan.start.line)
            );
          }

          const target = resolver.resolveImport(
            canonicalPath,
            stmt.modulePath,
            stmt.pathSpan,
            source.getLine(stmt.pathSpan.start.line)
          );

          const cycleIdx = activeStack.indexOf(target.canonicalPath);
          if (cycleIdx !== -1) {
            const chain = [...activeDisplayStack.slice(cycleIdx), target.displayPath].join(' -> ');
            throw new LexoraSemanticError(
              'LEX-SEM-011',
              `Circular module import detected: ${chain}.`,
              stmt.pathSpan,
              'Remove the circular import or extract shared functions into a common module.',
              source.getLine(stmt.pathSpan.start.line)
            );
          }

          const dependency = loadRecursive(target.canonicalPath, target.displayPath);
          edges.push({ statement: stmt, targetCanonicalPath: target.canonicalPath });
          importedByAlias.set(stmt.alias, dependency.exports);
        }

        const exports = analyzer.analyze(program, importedByAlias);
        const loaded: LoadedModule = {
          canonicalPath,
          displayPath,
          source,
          program,
          imports: edges,
          exports
        };

        modulesByCanonicalPath.set(canonicalPath, loaded);
        initializationOrder.push(canonicalPath);
        return loaded;
      } catch (err: unknown) {
        if(err instanceof RangeError)throw new LexoraSyntaxError('LEX-SYN-009','Expression or block nesting is too deep. Split it into smaller parts.');
        if (err instanceof LexoraError) {
          throw attachErrorSourceLine(err, (filePath, lineNum) =>
            sourcesByFilePath.get(filePath)?.getLine(lineNum)
          );
        }
        throw err;
      } finally {
        activeStack.pop();
        activeDisplayStack.pop();
      }
    };

    const entryTarget = resolver.resolveEntry(entrySource);
    loadRecursive(entryTarget.canonicalPath, entryTarget.displayPath, entrySource);

    return {
      entryCanonicalPath: entryTarget.canonicalPath,
      modulesByCanonicalPath,
      initializationOrder,
      sourcesByFilePath
    };
  }
}

export function createSourceFromModuleText(text: string, filePath: string): SourceFile {
  return createSourceFromText(text, filePath);
}
