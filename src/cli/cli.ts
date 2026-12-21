import { debug, repl } from './interactive.js';
import { formatSource } from '../tooling/format.js';
import { startStudio } from '../host/studio.js';
import { packages,packageCommands } from '../packages/manager.js';
import { createHost,loadPolicy } from '../host/index.js';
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
    '  lexora repl                        Interactive session (.help for commands)',
    '  lexora debug <file.lex> [--break=2,5]  Pause before selected lines',
    '  lexora format <file.lex>           Print formatted source without editing the file',
    '  lexora run <file.lex> [options]    Run a Lexora program',
    '  lexora check <file.lex>            Check syntax, scopes, and types without executing',
    '  lexora studio <project-folder> [--permissions=file.json] [--registry=folder]',
    '  lexora serve <app.lex> --permissions=file.json [--port=8080]',
    '  lexora version                     Display the Lexora version',
    '  lexora help                        Display this help message',
    '',
    '  lexora init | install | uninstall | update | list | search | publish',
    '  Package options: [name@version] [--registry=folder-or-url] [--offline]',
    'Options for "run":',
    '  --trace --profile           Print executed locations and summary counters to stderr',
    '  --max-steps=N --max-output=N --timeout-ms=N',
    '  --permissions=policy.json   Explicitly grant host permissions from a trusted file',
    '  -- arg ...                  Supply program arguments',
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
  let host:ReturnType<typeof createHost>|undefined;

  try {
    if (command === 'repl' && !rest.length) { repl(streams); return ExitCode.Success; }
    if (command === 'format' || command === 'debug') {
      if (!rest[0] || (command === 'format' && rest.length !== 1))
        throw new LexoraIOError('LEX-IO-004', 'Usage: lexora '+command+' <file.lex>');
      loadedSource = readSourceFileSync(rest[0]);
      if (command === 'debug') debug(loadedSource,rest.slice(1),streams);
      else streams.stdout(formatSource(loadedSource.content).replace(/\n$/, ''));
      return ExitCode.Success;
    }
    if(command==='studio'){startStudio(rest);return ExitCode.Success;}
    if(packageCommands.includes(command)){
      try{for(const line of packages(argv))streams.stdout(line);return ExitCode.Success;}
      catch(error){throw new LexoraIOError('LEX-IO-004',error instanceof Error?error.message:'Package operation failed.');}
    }
    const sep=command==='run'?rest.indexOf('--'):-1;
    const args=sep<0?[]:rest.splice(sep).slice(1);
    const perm=rest.findIndex(s=>s.startsWith('--permissions='));
    const policy=perm<0?undefined:rest.splice(perm,1)[0]!.slice('--permissions='.length);
    if (policy === '') throw new LexoraIOError('LEX-IO-004', 'Missing JSON file path for --permissions.');
    const serving=command==='serve';
    if (command==='run'||command==='check'||serving) host=createHost(loadPolicy(policy),args);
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
      checkSource(loadedSource,{registry:host!.registry});
      streams.stdout(`OK: '${rest[0]}' passed syntax and semantic checks.`);
      return ExitCode.Success;
    }

    if (command === 'run'||serving) {
      const portIndex=serving?rest.findIndex(s=>s.startsWith('--port=')):-1;
      const port=portIndex===-1?8080:parseUnsignedIntFlag('--port',rest.splice(portIndex,1)[0]!.slice(7),0);
      if(port>65535)throw new LexoraIOError('LEX-IO-004','Port must be at most 65535.');
      const flag=(name:string)=>{
        const index=rest.indexOf(name);
        if(index<0)return false;
        rest.splice(index,1);return true;
      };
      const limit=(name:string)=>{
        const index=rest.findIndex(s=>s.startsWith(name+'='));
        return index<0?undefined:parseUnsignedIntFlag(name,rest.splice(index,1)[0]!.slice(name.length+1),0);
      };
      const tracing=flag('--trace'),profiling=flag('--profile');
      const maxSteps=limit('--max-steps'),maxOutput=limit('--max-output'),timeoutMs=limit('--timeout-ms');
      const parsed = parseRunArgs(rest);
      loadedSource = readSourceFileSync(parsed.filePath);
      const started=performance.now();
      const result=runSource(loadedSource, {
        captureOutput:false, maxSteps,maxOutput,timeoutMs,
        trace:tracing ? e=>streams.stderr(e.span.filePath+':'+e.span.start.line+':'+e.span.start.column+' '+e.kind+' depth='+e.depth) : undefined,
        registry:host!.registry,
        maxLoopIterations: parsed.maxLoopIterations,
        maxRecursionDepth: parsed.maxRecursionDepth,
        output: streams.stdout
      });
      if(profiling)streams.stderr(JSON.stringify({...result.profile,modules:result.moduleGraph.initializationOrder.length,ms:+(performance.now()-started).toFixed(3)}));
      if(serving){
        const owner=host!;
        const server=owner.app.server(streams.stderr);
        const shutdown=()=>server.close();
        server.once('error',()=>{streams.stderr('Unable to start the local server.');process.exitCode=3;server.close();});
        server.once('close',()=>{
          process.off('SIGINT',shutdown);process.off('SIGTERM',shutdown);owner.close();
        });
        process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
        server.listen(port,'127.0.0.1',()=>{
          const address=server.address();
          if(address && typeof address!=='string')streams.stdout('Listening at http://127.0.0.1:'+address.port);
        });
        host=undefined;
      }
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
  } finally { host?.close(); }
}
