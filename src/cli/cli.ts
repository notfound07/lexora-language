import {
  LexoraError,
  LexoraIOError,
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError
} from '../core/errors.js';
import { checkSource, runSource } from '../core/pipeline.js';
import { readSourceFileSync, type SourceFile } from '../core/source.js';
import { LEXORA_TAGLINE, LEXORA_VERSION } from '../core/types.js';

export const ExitCode = {
  Success: 0,
  RuntimeError: 1,
  CompileError: 2,
  UsageOrIOError: 3
} as const;

export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];

export interface CliStreams {
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
}

const DEFAULT_STREAMS: CliStreams = {
  stdout: (msg: string) => process.stdout.write(`${msg}\n`),
  stderr: (msg: string) => process.stderr.write(`${msg}\n`)
};

export function getHelpText(): string {
  return [
    `Lexora v${LEXORA_VERSION} — ${LEXORA_TAGLINE}`,
    '',
    'Usage:',
    '  lexora run <file.lex> [options]    Run a Lexora program',
    '  lexora check <file.lex>            Check syntax, scopes, and types without executing',
    '  lexora version                     Display the Lexora version',
    '  lexora help                        Display this help message',
    '',
    'Options for "run":',
    '  --max-loops=<number>               Maximum total loop iterations (default: 10000)',
    '  --max-recursion=<number>           Maximum function recursion depth (default: 100)',
    '',
    'Exit Codes:',
    '  0  Success',
    '  1  Runtime error',
    '  2  Syntax or semantic error',
    '  3  CLI usage or file I/O error'
  ].join('\n');
}

interface ParsedRunOptions {
  readonly filePath: string;
  readonly maxLoopIterations?: number | undefined;
  readonly maxRecursionDepth?: number | undefined;
}

function parseUnsignedIntFlag(flagName: string, rawValue: string, minValue: number): number {
  if (!/^\d+$/.test(rawValue)) {
    throw new LexoraIOError(
      'LEX-IO-004',
      `Invalid value '${rawValue}' for '${flagName}'.`,
      `Provide an integer >= ${minValue} (for example: ${flagName}=${Math.max(minValue, 100)}).`
    );
  }
  const val = Number(rawValue);
  if (!Number.isSafeInteger(val) || val < minValue) {
    throw new LexoraIOError(
      'LEX-IO-004',
      `Invalid value '${rawValue}' for '${flagName}'.`,
      `Provide an integer >= ${minValue} (for example: ${flagName}=${Math.max(minValue, 100)}).`
    );
  }
  return val;
}

function parseRunArgs(args: readonly string[]): ParsedRunOptions {
  let filePath: string | undefined;
  let maxLoopIterations: number | undefined;
  let maxRecursionDepth: number | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg.startsWith('--max-loops=')) {
      maxLoopIterations = parseUnsignedIntFlag('--max-loops', arg.slice('--max-loops='.length), 0);
    } else if (arg === '--max-loops') {
      const next = args[i + 1];
      if (next === undefined) {
        throw new LexoraIOError(
          'LEX-IO-004',
          "Missing numeric value after '--max-loops'.",
          'Provide a non-negative integer (for example: --max-loops=5000).'
        );
      }
      maxLoopIterations = parseUnsignedIntFlag('--max-loops', next, 0);
      i += 1;
    } else if (arg.startsWith('--max-recursion=')) {
      maxRecursionDepth = parseUnsignedIntFlag(
        '--max-recursion',
        arg.slice('--max-recursion='.length),
        1
      );
    } else if (arg === '--max-recursion') {
      const next = args[i + 1];
      if (next === undefined) {
        throw new LexoraIOError(
          'LEX-IO-004',
          "Missing numeric value after '--max-recursion'.",
          'Provide a positive integer (for example: --max-recursion=100).'
        );
      }
      maxRecursionDepth = parseUnsignedIntFlag('--max-recursion', next, 1);
      i += 1;
    } else if (arg.startsWith('-')) {
      throw new LexoraIOError(
        'LEX-IO-004',
        `Unknown option '${arg}'.`,
        "Run 'lexora help' to see supported options."
      );
    } else if (filePath === undefined) {
      filePath = arg;
    } else {
      throw new LexoraIOError(
        'LEX-IO-004',
        `Unexpected extra argument '${arg}'.`,
        "Usage: 'lexora run <file.lex>'."
      );
    }
  }

  if (!filePath) {
    throw new LexoraIOError(
      'LEX-IO-004',
      "Missing source file path for 'run' command.",
      "Usage: 'lexora run <file.lex>'."
    );
  }

  return { filePath, maxLoopIterations, maxRecursionDepth };
}

function mapErrorExitCode(err: LexoraError): ExitCodeValue {
  if (err instanceof LexoraRuntimeError) return ExitCode.RuntimeError;
  if (err instanceof LexoraSyntaxError || err instanceof LexoraSemanticError) {
    return ExitCode.CompileError;
  }
  return ExitCode.UsageOrIOError;
}

/**
 * Executes the Lexora CLI with injected arguments and output streams.
 */
export function runCli(
  argv: readonly string[],
  streams: CliStreams = DEFAULT_STREAMS
): ExitCodeValue {
  const command = argv[0];
  const rest = argv.slice(1);

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    streams.stdout(getHelpText());
    return ExitCode.Success;
  }

  if (command === 'version' || command === '--version' || command === '-v') {
    streams.stdout(`lexora ${LEXORA_VERSION}`);
    return ExitCode.Success;
  }

  let loadedSource: SourceFile | undefined;

  try {
    if (command === 'check') {
      if (rest.length !== 1) {
        throw new LexoraIOError(
          'LEX-IO-004',
          rest.length === 0
            ? "Missing source file path for 'check' command."
            : `Unexpected extra arguments for 'check' command.`,
          "Usage: 'lexora check <file.lex>'."
        );
      }
      loadedSource = readSourceFileSync(rest[0]!);
      checkSource(loadedSource);
      streams.stdout(`OK: '${rest[0]}' passed syntax and semantic checks.`);
      return ExitCode.Success;
    }

    if (command === 'run') {
      const parsed = parseRunArgs(rest);
      loadedSource = readSourceFileSync(parsed.filePath);
      runSource(loadedSource, {
        maxLoopIterations: parsed.maxLoopIterations,
        maxRecursionDepth: parsed.maxRecursionDepth,
        output: streams.stdout
      });
      return ExitCode.Success;
    }

    throw new LexoraIOError(
      'LEX-IO-004',
      `Unknown command '${command}'.`,
      "Run 'lexora help' to see available commands (run, check, version, help)."
    );
  } catch (err: unknown) {
    if (err instanceof LexoraError) {
      streams.stderr(err.format((line) => loadedSource?.getLine(line)));
      return mapErrorExitCode(err);
    }

    const message = err instanceof Error ? err.message : String(err);
    streams.stderr(`Unexpected internal error: ${message}`);
    return ExitCode.UsageOrIOError;
  }
}
