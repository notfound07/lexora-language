import { readSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { checkSource, runSource } from '../core/pipeline.js';
import { createSourceFromText, type SourceFile } from '../core/source.js';
import { LexoraError, LexoraIOError } from '../core/errors.js';
import { Interpreter } from '../interpreter/interpreter.js';
import { Environment } from '../runtime/environment.js';
import type { CliStreams } from './cli.js';

export function repl(io: CliStreams): void {
  const input = createInterface({input:process.stdin, output:process.stdout, terminal:!!process.stdin.isTTY});
  let history = '', pending: string[] | undefined;
  let env = new Environment();
  let count = 0;
  const engine = new Interpreter({output:io.stdout, timeoutMs:3000, maxOutput:262144});
  function prompt() {
    if (process.stdin.isTTY) {
      input.setPrompt(pending ? '... ' : 'lex> ');
      input.prompt();
    }
  }
  const help = 'Use Say or = expression. .begin / .end for blocks, .cancel, .reset, .exit';
  if (process.stdin.isTTY) io.stdout(help);
  input.on('line', raw => {
    const cmd = raw.trim();
    if (cmd === '.exit') { input.close(); return; }
    if (cmd === '.reset') { history = ''; count = 0; env = new Environment(); pending = undefined; }
    else if (cmd === '.help') io.stdout(help);
    else if (cmd === '.cancel') pending = undefined;
    else if (!pending && cmd === '.begin') pending = [];
    else if (pending && cmd !== '.end') pending.push(raw);
    else if (cmd) {
      const cell = pending ? pending.join('\n') : cmd.startsWith('=') ? 'Say '+cmd.slice(1) : raw;
      pending = undefined;
      const next = history + cell + '\n';
      try {
        if (next.length > 65536) throw Error('Session too large. Use .reset to start again.');
        const {program} = checkSource(createSourceFromText(next));
        // Check names against previous cells but never repeat their side effects.
        engine.execute({...program, statements:program.statements.slice(count)},env);
        count = program.statements.length;
        history = next;
      } catch (error) {
        io.stderr(error instanceof LexoraError ? error.format() : String(error));
        if (error instanceof LexoraError && error.category === 'RuntimeError') {
          // A failed cell may already have changed bindings.
          env = new Environment(); history = ''; count = 0;
          io.stderr('Session reset after runtime failure.');
        }
      }
    }
    prompt();
  });
  prompt();
}

function readCommand(): string {
  const byte = Buffer.alloc(1);
  let command = '';
  while (readSync(0,byte,0,1,null)) {
    if (byte[0] === 10) return command.trim();
    if (command.length < 256) command += byte.toString();
  }
  return 'quit';
}

export function debug(source: SourceFile, args: readonly string[], io: CliStreams): void {
  const stops = new Set<number>();
  function add(value: string) {
    if (!/^[1-9]\d*$/.test(value) || Number(value)>source.lineCount)
      throw new LexoraIOError('LEX-IO-004','Choose a breakpoint line in the entry file.');
    stops.add(Number(value));
  }
  for (const arg of args) {
    if (!arg.startsWith('--break=')) throw new LexoraIOError('LEX-IO-004','Use --break=2,5');
    arg.slice(8).split(',').forEach(add);
  }
  let step = !stops.size;
  const quit = new Error('Stopped');
  try {
    runSource(source, {captureOutput:false, output:io.stdout, trace({span,kind,depth}) {
      const line = span.start.line;
      const entry = span.filePath === source.filePath;
      if (!step && !(entry && stops.has(line))) return;
      io.stderr('Paused '+span.filePath+':'+line+' '+kind+' depth='+depth);
      if (entry) io.stderr(source.getLine(line) ?? '');
      for (;;) {
        io.stderr('debug> step | continue | break N | clear N | quit');
        const cmd = readCommand();
        if (cmd==='q'||cmd==='quit') throw quit;
        if (cmd==='s'||cmd==='step'||!cmd) { step=true; return; }
        if (cmd==='c'||cmd==='continue') { step=false; return; }
        if (/^break \d+$/.test(cmd)) add(cmd.slice(6));
        if (/^clear \d+$/.test(cmd)) stops.delete(Number(cmd.slice(6)));
      }
    }});
  } catch (e) { if (e!==quit) throw e; }
}
