import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExitCode, LEXORA_VERSION, runCli } from '../../src/index.js';

function invokeCli(args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runCli(args, {
    stdout: (msg) => out.push(msg),
    stderr: (msg) => err.push(msg)
  });
  return { code, out, err };
}

describe('cli/runCli', () => {
  it('keeps the package, lockfile, CLI and public version in sync', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
    expect(LEXORA_VERSION).toBe(pkg.version);
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages[''].version).toBe(pkg.version);
    for (const flag of ['version', '--version', '-v']) {
      expect(invokeCli([flag])).toEqual({
        code: ExitCode.Success,
        out: [`lexora ${pkg.version}`],
        err: []
      });
    }
    expect(invokeCli(['help']).out[0]).toContain(`Lexora v${pkg.version}`);
  });

  it.each(['check', 'run', 'serve'])('rejects an empty permission filename for %s', command => {
    const result = invokeCli([command, 'examples/callbacks.lex', '--permissions=']);
    expect(result.code).toBe(ExitCode.UsageOrIOError);
    expect(result.err.join(' ')).toContain('--permissions');
    expect(result.out).toEqual([]);
  });

  it('shows run and check commands in help', () => {
    const help = invokeCli(['help']);
    expect(help.code).toBe(ExitCode.Success);
    expect(help.out.join('\n')).toContain('lexora run <file.lex>');
    expect(help.out.join('\n')).toContain('lexora check <file.lex>');
  });

  it('runs and checks valid .lex files and returns exit code 0', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexora-cli-'));
    try {
      const file = path.join(tmpDir, 'prog.lex');
      fs.writeFileSync(file, 'Remember x as 7\r\nSay x * 6\r\n', 'utf8');

      const checked = invokeCli(['check', file]);
      expect(checked.code).toBe(ExitCode.Success);
      expect(checked.out[0]).toContain('passed syntax and semantic checks');

      const executed = invokeCli(['run', file]);
      expect(executed.code).toBe(ExitCode.Success);
      expect(executed.out).toEqual(['42']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns distinct meaningful exit codes for syntax, semantic, runtime, and IO errors', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexora-cli-err-'));
    try {
      // Missing file -> UsageOrIOError (3)
      const missing = invokeCli(['run', path.join(tmpDir, 'nope.lex')]);
      expect(missing.code).toBe(ExitCode.UsageOrIOError);
      expect(missing.err.join('\n')).toContain('LEX-IO-001');

      // Wrong extension -> UsageOrIOError (3)
      const txtFile = path.join(tmpDir, 'bad.txt');
      fs.writeFileSync(txtFile, 'Say "hi"', 'utf8');
      const wrongExt = invokeCli(['run', txtFile]);
      expect(wrongExt.code).toBe(ExitCode.UsageOrIOError);
      expect(wrongExt.err.join('\n')).toContain('LEX-IO-003');

      // Syntax error -> CompileError (2)
      const synFile = path.join(tmpDir, 'syn.lex');
      fs.writeFileSync(synFile, 'Remember x 10', 'utf8');
      const syn = invokeCli(['check', synFile]);
      expect(syn.code).toBe(ExitCode.CompileError);
      expect(syn.err.join('\n')).toContain('LEX-SYN-006');

      // Semantic error -> CompileError (2)
      const semFile = path.join(tmpDir, 'sem.lex');
      fs.writeFileSync(semFile, 'Say (unknown var)', 'utf8');
      const sem = invokeCli(['run', semFile]);
      expect(sem.code).toBe(ExitCode.CompileError);
      expect(sem.err.join('\n')).toContain('LEX-SEM-001');

      // Runtime error -> RuntimeError (1)
      const runFile = path.join(tmpDir, 'run.lex');
      fs.writeFileSync(runFile, 'Remember d as 0\nSay 10 / d', 'utf8');
      const runErr = invokeCli(['run', runFile]);
      expect(runErr.code).toBe(ExitCode.RuntimeError);
      expect(runErr.err.join('\n')).toContain('LEX-RUN-001');

      // Loop limit CLI flag -> RuntimeError (1)
      const loopFile = path.join(tmpDir, 'loop.lex');
      fs.writeFileSync(loopFile, 'Repeat 20 times\nSay "a"\nEnd repeat', 'utf8');
      const loopLimit = invokeCli(['run', loopFile, '--max-loops=5']);
      expect(loopLimit.code).toBe(ExitCode.RuntimeError);
      expect(loopLimit.err.join('\n')).toContain('LEX-RUN-006');

      // Unknown CLI command -> UsageOrIOError (3)
      const unknownCmd = invokeCli(['bogus']);
      expect(unknownCmd.code).toBe(ExitCode.UsageOrIOError);

      // Empty or malformed --max-loops / --max-recursion flags -> UsageOrIOError (3)
      const emptyLoops = invokeCli(['run', loopFile, '--max-loops=']);
      expect(emptyLoops.code).toBe(ExitCode.UsageOrIOError);
      expect(emptyLoops.err.join('\n')).toContain('LEX-IO-004');

      const emptyRec = invokeCli(['run', loopFile, '--max-recursion=']);
      expect(emptyRec.code).toBe(ExitCode.UsageOrIOError);

      // Space-separated --max-loops flag works cleanly
      const spaceLoops = invokeCli(['run', loopFile, '--max-loops', '5']);
      expect(spaceLoops.code).toBe(ExitCode.RuntimeError);
      expect(spaceLoops.err.join('\n')).toContain('LEX-RUN-006');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('spawns the built CLI process and verifies real OS exit codes', () => {
    const binPath = path.resolve(process.cwd(), 'dist/cli/bin.js');
    const acceptancePath = path.resolve(process.cwd(), 'examples/acceptance.lex');
    const out = execFileSync(process.execPath, [binPath, 'run', acceptancePath], {
      encoding: 'utf8'
    });
    expect(out.trim().split(/\r?\n/)).toEqual([
      'Welcome to Lexora',
      'You are an adult',
      '30'
    ]);
  });
});
