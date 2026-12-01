import type { Program } from '../ast/nodes.js';
import { createSourceFromText, type SourceFile } from './source.js';
import { Lexer } from '../lexer/lexer.js';
import { SentenceNormalizer } from '../normalizer/normalizer.js';
import { Parser } from '../parser/parser.js';
import { SemanticAnalyzer } from '../semantic/analyzer.js';
import { OperationRegistry } from '../runtime/registry.js';
import { createStandardRegistry } from '../standard-library/stdlib.js';
import { Interpreter, type InterpreterOptions } from '../interpreter/interpreter.js';

export interface CheckResult {
  readonly source: SourceFile;
  readonly program: Program;
  readonly registry: OperationRegistry;
}

export interface RunResult {
  readonly source: SourceFile;
  readonly program: Program;
  readonly output: readonly string[];
}

export interface PipelineOptions {
  readonly registry?: OperationRegistry | undefined;
  readonly maxLoopIterations?: number | undefined;
  readonly maxRecursionDepth?: number | undefined;
  readonly output?: ((line: string) => void) | undefined;
}

/**
 * Runs source reading -> lexing -> phrase normalization -> parsing -> semantic analysis.
 */
export function checkSource(
  source: SourceFile,
  options: Pick<PipelineOptions, 'registry'> = {}
): CheckResult {
  const registry = options.registry ?? createStandardRegistry();
  const lexer = new Lexer();
  const normalizer = new SentenceNormalizer();
  const parser = new Parser();
  const analyzer = new SemanticAnalyzer(registry.listSignatures());

  const lexedLines = lexer.tokenize(source);
  const normalizedLines = normalizer.normalize(lexedLines);
  const program = parser.parse(normalizedLines, source.filePath);
  analyzer.analyze(program);

  return { source, program, registry };
}

/**
 * Checks and executes a Lexora SourceFile through the custom AST interpreter.
 */
export function runSource(source: SourceFile, options: PipelineOptions = {}): RunResult {
  const { program, registry } = checkSource(source, { registry: options.registry });
  const captured: string[] = [];

  const interpreterOptions: InterpreterOptions = {
    registry,
    maxLoopIterations: options.maxLoopIterations,
    maxRecursionDepth: options.maxRecursionDepth,
    output: (line: string) => {
      captured.push(line);
      options.output?.(line);
    }
  };

  const interpreter = new Interpreter(interpreterOptions);
  interpreter.execute(program);

  return { source, program, output: captured };
}

/**
 * Convenience helper to check and execute inline Lexora source code.
 */
export function runText(
  code: string,
  filePath = '<inline>',
  options: PipelineOptions = {}
): RunResult {
  return runSource(createSourceFromText(code, filePath), options);
}
