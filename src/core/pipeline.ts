import type { Program } from '../ast/nodes.js';
import { attachErrorSourceLine, LexoraError } from './errors.js';
import {
  ModuleLoader,
  type ModuleGraph,
  type ModuleResolver
} from './module-loader.js';
import { createSourceFromText, type SourceFile } from './source.js';
import { OperationRegistry } from '../runtime/registry.js';
import { createStandardRegistry } from '../standard-library/stdlib.js';
import { Interpreter, type InterpreterOptions, type ExecutionControls } from '../interpreter/interpreter.js';

export interface CheckResult {
  readonly source: SourceFile;
  readonly program: Program;
  readonly registry: OperationRegistry;
  readonly moduleGraph: ModuleGraph;
}

export interface RunResult {
  readonly profile: Interpreter['profile'];
  readonly source: SourceFile;
  readonly program: Program;
  readonly output: readonly string[];
  readonly moduleGraph: ModuleGraph;
}

export interface PipelineOptions extends ExecutionControls {
  readonly captureOutput?:boolean | undefined;
  readonly registry?: OperationRegistry | undefined;
  readonly maxLoopIterations?: number | undefined;
  readonly maxRecursionDepth?: number | undefined;
  readonly output?: ((line: string) => void) | undefined;
  readonly moduleRootDir?: string | undefined;
  readonly moduleResolver?: ModuleResolver | undefined;
}

/**
 * Runs source reading -> lexing -> phrase normalization -> parsing -> semantic analysis
 * across the entry program and any relative `.lex` module imports.
 */
export function checkSource(
  source: SourceFile,
  options: Pick<PipelineOptions, 'registry' | 'moduleRootDir' | 'moduleResolver'> = {}
): CheckResult {
  const registry = options.registry ?? createStandardRegistry();
  const loader = new ModuleLoader();
  const moduleGraph = loader.loadGraph(source, {
    registry,
    rootDir: options.moduleRootDir,
    resolver: options.moduleResolver
  });
  const entryModule = moduleGraph.modulesByCanonicalPath.get(moduleGraph.entryCanonicalPath)!;

  return {
    source,
    program: entryModule.program,
    registry,
    moduleGraph
  };
}

/**
 * Checks and executes a Lexora SourceFile and its module dependency graph through
 * the custom AST interpreter.
 */
export function runSource(source: SourceFile, options: PipelineOptions = {}): RunResult {
  const { program, registry, moduleGraph } = checkSource(source, {
    registry: options.registry,
    moduleRootDir: options.moduleRootDir,
    moduleResolver: options.moduleResolver
  });
  const captured: string[] = [];

  const interpreterOptions: InterpreterOptions = {
    registry,
    trace:options.trace, signal:options.signal, maxSteps:options.maxSteps,
    maxOutput:options.maxOutput, timeoutMs:options.timeoutMs,
    maxLoopIterations: options.maxLoopIterations,
    maxRecursionDepth: options.maxRecursionDepth,
    output: (line: string) => {
      if(options.captureOutput!==false)captured.push(line);
      options.output?.(line);
    }
  };

  const interpreter = new Interpreter(interpreterOptions);
  try {
    interpreter.executeGraph(moduleGraph);
  } catch (err: unknown) {
    if (err instanceof LexoraError) {
      throw attachErrorSourceLine(err, (filePath, lineNum) =>
        moduleGraph.sourcesByFilePath.get(filePath)?.getLine(lineNum)
      );
    }
    throw err;
  }

  return { source, program, output: captured, moduleGraph, profile:interpreter.profile };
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
