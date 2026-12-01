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
export { checkSource, runSource, runText } from './core/pipeline.js';
export type { CheckResult, PipelineOptions, RunResult } from './core/pipeline.js';
export { Lexer } from './lexer/lexer.js';
export { SentenceNormalizer } from './normalizer/normalizer.js';
export { DEFAULT_PHRASE_REGISTRY, PhraseRegistry, RESERVED_KEYWORDS } from './normalizer/phrase-registry.js';
export { Parser } from './parser/parser.js';
export { SemanticAnalyzer } from './semantic/analyzer.js';
export { OperationRegistry } from './runtime/registry.js';
export { createStandardRegistry } from './standard-library/stdlib.js';
export { Interpreter } from './interpreter/interpreter.js';
export { runCli, ExitCode } from './cli/cli.js';
export type { CliStreams, ExitCodeValue } from './cli/cli.js';
