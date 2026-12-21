export { LEXORA_FILE_EXTENSION, LEXORA_TAGLINE, LEXORA_VERSION } from './core/types.js';

export type { SourceLocation, SourceSpan } from './core/types.js';
export {
  LexoraError,
  LexoraIOError,
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError
} from './core/errors.js';
export {
  SourceFile,
  createSourceFromText,
  normalizeSourceText,
  readSourceFileSync
} from './core/source.js';
export {
  FileSystemModuleResolver,
  ModuleLoader,
  isContainedWithinRoot
} from './core/module-loader.js';
export type {
  LoadedModule,
  ModuleGraph,
  ModuleLoaderOptions,
  ModuleResolver,
  ResolvedImportEdge,
  ResolvedModuleTarget
} from './core/module-loader.js';
export { checkSource, runSource, runText } from './core/pipeline.js';
export type { CheckResult, PipelineOptions, RunResult } from './core/pipeline.js';
export { Lexer } from './lexer/lexer.js';
export { SentenceNormalizer } from './normalizer/normalizer.js';
export { DEFAULT_PHRASE_REGISTRY, PhraseRegistry, RESERVED_KEYWORDS } from './normalizer/phrase-registry.js';
export { Parser } from './parser/parser.js';
export { SemanticAnalyzer } from './semantic/analyzer.js';
export { OperationRegistry } from './runtime/registry.js';
export { createStandardRegistry } from './standard-library/stdlib.js';
export type { TraceEvent,ExecutionControls } from './interpreter/interpreter.js';
export { Interpreter } from './interpreter/interpreter.js';
export {sqlite,type DatabaseAdapter,type Connection} from './host/database.js';
export { packages } from './packages/manager.js';
export { createHost, loadPolicy, type HostPolicy } from './host/index.js';
export { runCli, ExitCode } from './cli/cli.js';
export type { CliStreams, ExitCodeValue } from './cli/cli.js';
