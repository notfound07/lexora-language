import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ExitCode,
  FileSystemModuleResolver,
  Interpreter,
  Lexer,
  LexoraIOError,
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError,
  Parser,
  SemanticAnalyzer,
  SentenceNormalizer,
  checkSource,
  createSourceFromText,
  isContainedWithinRoot,
  readSourceFileSync,
  runCli,
  runSource,
  runText,
  type ModuleResolver
} from '../../src/index.js';

const tempDirs: string[] = [];

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexora-mod-'));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
  return dir;
}

function runProjectFile(dir: string, entryRelPath = 'main.lex', maxLoopIterations?: number, maxRecursionDepth?: number) {
  const entryPath = path.join(dir, entryRelPath);
  const src = readSourceFileSync(entryPath);
  return runSource(src, {
    maxLoopIterations,
    maxRecursionDepth
  });
}

function checkProjectFile(dir: string, entryRelPath = 'main.lex') {
  const entryPath = path.join(dir, entryRelPath);
  return checkSource(readSourceFileSync(entryPath));
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Lexora V0.2 Stage 7: Modules & Imports', () => {
  it('supports basic module import, multiple functions, and qualified statement/expression calls', () => {
    const dir = makeTempProject({
      'math.lex': [
        'Define function ping',
        '    Say "pong"',
        'End',
        'Define function calculate with a, b',
        '    Return a * b + 1',
        'End',
        'Define function sum_three with x, y, z',
        '    Return x + y + z',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import math from "math.lex"',
        'Run math\'s ping',
        'Remember res as run math\'s calculate with 10, 20',
        'Remember total as the result of calling math\'s sum_three with 1, 2, 3',
        'Say res',
        'Say total'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    expect(output).toEqual(['pong', '201', '6']);
  });

  it('supports multi-word module aliases and multi-word exported function names', () => {
    const dir = makeTempProject({
      'text-tools.lex': [
        'Define function wrap title with title text',
        '    Return "=== ${title text} ==="',
        'End',
        'Define function emit wrapped with title text',
        '    Say run wrap title with title text',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import text tools from \'./text-tools.lex\'',
        'Say run text tools\'s wrap title with "Lexora"',
        'Call text tools\'s emit wrapped with "Modules"'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    expect(output).toEqual(['=== Lexora ===', '=== Modules ===']);
  });

  it('supports relative, nested, and parent-within-root module imports', () => {
    const dir = makeTempProject({
      'shared/base.lex': [
        'Define function double val with n',
        '    Return n * 2',
        'End'
      ].join('\n'),
      'features/calc.lex': [
        'Import base from "../shared/base.lex"',
        'Define function quad with n',
        '    Remember once as run base\'s double val with n',
        '    Return run base\'s double val with once',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import calc from "features/calc.lex"',
        'Say run calc\'s quad with 5'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    expect(output).toEqual(['20']);
  });

  it('caches modules across diamond and repeated imports so initialization runs once', () => {
    const dir = makeTempProject({
      'counter.lex': [
        'Say "INIT counter"',
        'Remember calls as 0',
        'Define function tick',
        '    Add 1 to calls',
        '    Return calls',
        'End'
      ].join('\n'),
      'left.lex': [
        'Import c from "counter.lex"',
        'Say "INIT left"',
        'Define function bump left',
        '    Return run c\'s tick',
        'End'
      ].join('\n'),
      'right.lex': [
        'Import c from "counter.lex"',
        'Say "INIT right"',
        'Define function bump right',
        '    Return run c\'s tick',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import first counter from "counter.lex"',
        'Import l from "left.lex"',
        'Import r from "right.lex"',
        'Import second counter from "./counter.lex"',
        'Say "t1: ${run first counter\'s tick}"',
        'Say "t2: ${run l\'s bump left}"',
        'Say "t3: ${run r\'s bump right}"',
        'Say "t4: ${run second counter\'s tick}"'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    expect(output).toEqual([
      'INIT counter',
      'INIT left',
      'INIT right',
      't1: 1',
      't2: 2',
      't3: 3',
      't4: 4'
    ]);
  });

  it('isolates module scopes while letting exported functions retain module closures', () => {
    const dir = makeTempProject({
      'bank.lex': [
        'Remember balance as 100',
        'Remember secret pin as "9999"',
        'If true',
        '    Define function nested secret',
        '        Return "nope"',
        '    End',
        'End',
        'Define function helper add with delta',
        '    Add delta to balance',
        '    Return balance',
        'End',
        'Define function deposit with amount',
        '    Return run helper add with amount',
        'End',
        'Define function read balance',
        '    Return balance',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import bank from "bank.lex"',
        'Remember balance as 5',
        'Say "Before main balance: ${balance}"',
        'Say "Bank deposit: ${run bank\'s deposit with 25}"',
        'Say "Bank balance: ${run bank\'s read balance}"',
        'Say "Main balance preserved: ${balance}"'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    expect(output).toEqual([
      'Before main balance: 5',
      'Bank deposit: 125',
      'Bank balance: 125',
      'Main balance preserved: 5'
    ]);
  });

  it('supports dictionaries, lists, named/optional args, loops, and string interpolation across modules', () => {
    const dir = makeTempProject({
      'toolkit.lex': [
        'Remember default prefix as "ITEM"',
        'Define function format bundle with item, prefix = default prefix, tags = ["base"]',
        '    Remember copy as item',
        '    Add "tagged" to tags',
        '    Set copy\'s processed to true',
        '    Return { label: "${prefix}: ${copy\'s name}", count: the length of tags, data: copy }',
        'End',
        'Define function sum before stop with items, stop value = 0',
        '    Remember total as 0',
        '    For each n in items',
        '        If n equals stop value',
        '            Break',
        '        End',
        '        If n is less than 0',
        '            Continue',
        '        End',
        '        Add n to total',
        '    End',
        '    Return total',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import kit from "toolkit.lex"',
        'Remember default prefix as "WRONG"',
        'Remember payload as { name: "Widget", processed: false }',
        'Remember my tags as ["vip"]',
        'Remember res as run kit\'s format bundle with tags: my tags, item: payload',
        'Say "${res\'s label} | ${res\'s count} | ${res\'s data\'s processed}"',
        'Say "${payload\'s processed} | ${the length of my tags}"',
        'Say run kit\'s sum before stop with items: [-5, 4, 6, 99, 10], stop value: 99'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    expect(output).toEqual([
      'ITEM: Widget | 2 | true',
      'false | 1',
      '10'
    ]);
  });

  it('enforces missing file, bad extension, traversal, absolute path, and symlink escape protections', () => {
    expect(isContainedWithinRoot('/tmp/proj', '/tmp/proj/math.lex')).toBe(true);
    expect(isContainedWithinRoot('/tmp/proj', '/tmp/proj-evil/math.lex')).toBe(false);
    expect(isContainedWithinRoot('/tmp/proj', '/tmp/proj')).toBe(false);

    const outerDir = makeTempProject({
      'secret.lex': 'Define function steal\nReturn "secret"\nEnd\n',
      'notes.txt': 'Define function nope\nReturn 1\nEnd\n'
    });

    const projectDir = makeTempProject({
      'inside.txt': 'not lexora',
      'subdir/helper.lex': 'Import escape from "../../outside/secret.lex"\n',
      'dirpkg.lex/inner.lex': 'Say "dir"'
    });

    // Missing file
    try {
      checkSource(createSourceFromText('Import missing from "does-not-exist.lex"', path.join(projectDir, 'main.lex')));
      expect.fail('Expected missing module error');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraIOError);
      expect((err as LexoraIOError).code).toBe('LEX-IO-001');
    }

    // Wrong extension
    try {
      checkSource(createSourceFromText('Import bad from "inside.txt"', path.join(projectDir, 'main.lex')));
      expect.fail('Expected extension error');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraIOError);
      expect((err as LexoraIOError).code).toBe('LEX-IO-003');
    }

    // Escape native separators in Lexora source so the module loader sees the full path.
    for (const absolute of [path.join(outerDir, 'secret.lex'), String.raw`C:\Users\Lexora\secret.lex`]) {
      const source = createSourceFromText(
        `Import abs from ${JSON.stringify(absolute)}`,
        path.join(projectDir, 'main.lex')
      );
      expect(() => checkSource(source)).toThrowError(expect.objectContaining({ code: 'LEX-IO-005' }));
    }

    // Traversal with ../ outside root (even nested or nonexistent)
    for (const badImport of ['../outside.lex', '../secret.lex', './../missing.lex', '']) {
      try {
        checkSource(
          createSourceFromText(`Import bad from "${badImport}"`, path.join(projectDir, 'main.lex'))
        );
        expect.fail(`Expected traversal rejection for ${badImport}`);
      } catch (err) {
        expect((err as LexoraIOError).code).toBe('LEX-IO-005');
      }
    }

    // Nested traversal from subfolder escaping root
    try {
      checkSource(
        createSourceFromText('Import sub from "subdir/helper.lex"', path.join(projectDir, 'main.lex'))
      );
      expect.fail('Expected nested traversal rejection');
    } catch (err) {
      expect((err as LexoraIOError).code).toBe('LEX-IO-005');
    }

    // Directory target named *.lex rejected
    try {
      checkSource(
        createSourceFromText('Import d from "dirpkg.lex"', path.join(projectDir, 'main.lex'))
      );
      expect.fail('Expected directory target rejection');
    } catch (err) {
      expect((err as LexoraIOError).code).toBe('LEX-IO-005');
    }

    // Symlink file escape outside root
    fs.symlinkSync(path.join(outerDir, 'secret.lex'), path.join(projectDir, 'link-secret.lex'));
    try {
      checkSource(
        createSourceFromText('Import s from "link-secret.lex"', path.join(projectDir, 'main.lex'))
      );
      expect.fail('Expected symlink escape rejection');
    } catch (err) {
      const ioErr = err as LexoraIOError;
      expect(ioErr.code).toBe('LEX-IO-005');
      expect(ioErr.message).toContain('symlink');
    }

    // Symlink directory escape outside root
    fs.symlinkSync(outerDir, path.join(projectDir, 'link-dir'));
    try {
      checkSource(
        createSourceFromText('Import s from "link-dir/secret.lex"', path.join(projectDir, 'main.lex'))
      );
      expect.fail('Expected directory symlink escape rejection');
    } catch (err) {
      expect((err as LexoraIOError).code).toBe('LEX-IO-005');
    }

    // Symlink inside project pointing to non-.lex file rejected
    fs.symlinkSync(path.join(projectDir, 'inside.txt'), path.join(projectDir, 'fake.lex'));
    try {
      checkSource(
        createSourceFromText('Import s from "fake.lex"', path.join(projectDir, 'main.lex'))
      );
      expect.fail('Expected symlink extension rejection');
    } catch (err) {
      expect((err as LexoraIOError).code).toBe('LEX-IO-003');
    }

    // Inline code without file path cannot silently load from CWD
    expect(() => runText('Import m from "package.json"')).toThrowError(LexoraIOError);
  });

  it('detects circular module imports (self, mutual, multi-hop, entry cycle) with cycle chain', () => {
    // 2-node mutual cycle
    const mutualDir = makeTempProject({
      'a.lex': 'Import b from "b.lex"\nDefine function fa\nReturn 1\nEnd\n',
      'b.lex': 'Import a from "a.lex"\nDefine function fb\nReturn 2\nEnd\n',
      'main.lex': 'Import a from "a.lex"\nSay run a\'s fa\n'
    });
    try {
      checkProjectFile(mutualDir);
      expect.fail('Expected mutual cycle error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-011');
      expect(sem.message).toContain('Circular module import detected');
      expect(sem.message).toContain('a.lex -> b.lex -> a.lex');
    }

    // Entry back-import cycle: main -> a -> main
    const entryCycleDir = makeTempProject({
      'a.lex': 'Import m from "main.lex"\nDefine function ping\nReturn 1\nEnd\n',
      'main.lex': 'Import a from "a.lex"\nSay run a\'s ping\n'
    });
    try {
      checkProjectFile(entryCycleDir);
      expect.fail('Expected entry cycle error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-011');
      expect(sem.message).toContain('->');
    }

    // Self-import cycle: self -> self
    const selfDir = makeTempProject({
      'self.lex': 'Import me from "self.lex"\nDefine function f\nReturn 1\nEnd\n',
      'main.lex': 'Import s from "self.lex"\nSay run s\'s f\n'
    });
    try {
      checkProjectFile(selfDir);
      expect.fail('Expected self cycle error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-011');
      expect(sem.message).toContain('self.lex -> self.lex');
    }
  });

  it('propagates module initialization failures and compile errors with exact source file and line', () => {
    const dir = makeTempProject({
      'broken-init.lex': [
        'Remember value as 10',
        'Remember boom as value / 0',
        'Define function get value',
        '    Return value',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import broken from "broken-init.lex"',
        'Say run broken\'s get value'
      ].join('\n')
    });

    try {
      runProjectFile(dir);
      expect.fail('Expected module init failure');
    } catch (err) {
      const runErr = err as LexoraRuntimeError;
      expect(runErr.code).toBe('LEX-RUN-001');
      const formatted = runErr.format();
      expect(formatted).toContain('broken-init.lex:2:');
      expect(formatted).toContain('Remember boom as value / 0');
    }

    // Shared loop & recursion limits enforced across module calls
    const limitDir = makeTempProject({
      'looper.lex': [
        'Define function spin with limit count',
        '    Repeat limit count times',
        '        Remember x as 1',
        '    End',
        '    Return 1',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import looper from "looper.lex"',
        'Repeat 6 times',
        '    Remember v as run looper\'s spin with 3',
        'End'
      ].join('\n')
    });

    try {
      runProjectFile(limitDir, 'main.lex', 10);
      expect.fail('Expected loop limit error across modules');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-006');
    }

    const recDir = makeTempProject({
      'deep.lex': [
        'Define function down with n',
        '    If n is 0',
        '        Return 0',
        '    End',
        '    Return run down with n - 1',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import d from "deep.lex"',
        'Say run d\'s down with 20'
      ].join('\n')
    });
    try {
      runProjectFile(recDir, 'main.lex', 1000, 5);
      expect.fail('Expected recursion limit error across modules');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-007');
    }
  });

  it('rejects duplicate aliases, private variable access, unknown qualified calls, invalid module mutations, and non-top-level imports', () => {
    const dir = makeTempProject({
      'dep.lex': 'Define function ok\nReturn 1\nEnd\n',
      'mod.lex': [
        'Import inner from "dep.lex"',
        'Remember secret as 42',
        'If true',
        '    Define function local fn',
        '        Return 2',
        '    End',
        'End',
        'Define function greet with name',
        '    Return "hi ${name}"',
        'End'
      ].join('\n')
    });

    const checkSnippet = (code: string, expectedCode: string, expectedMsg: string | RegExp) => {
      try {
        checkSource(createSourceFromText(code, path.join(dir, 'main.lex')));
        expect.fail(`Expected ${expectedCode} for:\n${code}`);
      } catch (err) {
        const lexErr = err as LexoraSemanticError | LexoraSyntaxError;
        expect(lexErr.code).toBe(expectedCode);
        if (typeof expectedMsg === 'string') {
          expect(lexErr.message).toContain(expectedMsg);
        } else {
          expect(lexErr.message).toMatch(expectedMsg);
        }
      }
    };

    // Duplicate alias
    checkSnippet(
      'Import m from "dep.lex"\nImport m from "mod.lex"',
      'LEX-SEM-011',
      "Duplicate module import alias 'm'"
    );

    // Unknown module alias
    checkSnippet(
      'Import m from "mod.lex"\nRun missing\'s greet with "Ada"',
      'LEX-SEM-011',
      "Unknown module 'missing'"
    );

    // Unknown exported function
    checkSnippet(
      'Import m from "mod.lex"\nRun m\'s nonexistent',
      'LEX-SEM-011',
      "Module 'm' has no exported function 'nonexistent'"
    );

    // Calling private variable as function
    checkSnippet(
      'Import m from "mod.lex"\nRun m\'s secret',
      'LEX-SEM-011',
      "'secret' is a module-local variable"
    );

    // Reading private module variable directly
    checkSnippet(
      'Import m from "mod.lex"\nSay m\'s secret',
      'LEX-SEM-011',
      "'secret' is a module-local variable"
    );

    // Reading private block function or nested import alias
    checkSnippet(
      'Import m from "mod.lex"\nRun m\'s local fn',
      'LEX-SEM-011',
      'not exported'
    );
    checkSnippet(
      'Import m from "mod.lex"\nSay m\'s inner',
      'LEX-SEM-011',
      'internal import'
    );

    // Reading exported function without run/Run
    checkSnippet(
      'Import m from "mod.lex"\nSay m\'s greet',
      'LEX-SEM-011',
      'exported function, not a value'
    );

    // Using module alias as runtime value or mutating module namespace
    checkSnippet(
      'Import m from "mod.lex"\nSay m',
      'LEX-SEM-011',
      'cannot be used directly as a value'
    );
    checkSnippet(
      'Import m from "mod.lex"\nSet m\'s greet to 5',
      'LEX-SEM-011',
      'read-only'
    );
    checkSnippet(
      'Import m from "mod.lex"\nRemember m as 10',
      'LEX-SEM-011',
      'conflicts with imported module alias'
    );

    // Calling qualified function on a regular variable instead of a module
    checkSnippet(
      'Remember person as { name: "Ada" }\nRun person\'s name',
      'LEX-SEM-011',
      'not an imported module'
    );

    // Non-top-level Import rejected cleanly
    checkSnippet(
      'If true\n    Import m from "dep.lex"\nEnd',
      'LEX-SEM-011',
      'top level'
    );

    // Argument mismatch in cross-module call caught statically
    checkSnippet(
      'Import m from "mod.lex"\nSay run m\'s greet',
      'LEX-SEM-005',
      'expects 1 argument'
    );
  });

  it('runs and checks examples/modules/main.lex through the CLI cleanly', () => {
    const out: string[] = [];
    const err: string[] = [];
    const exampleMain = path.resolve(process.cwd(), 'examples/modules/main.lex');

    const checkCode = runCli(['check', exampleMain], {
      stdout: (m) => out.push(m),
      stderr: (m) => err.push(m)
    });
    expect(checkCode).toBe(ExitCode.Success);
    expect(err).toEqual([]);

    const runOut: string[] = [];
    const runCode = runCli(['run', exampleMain], {
      stdout: (m) => runOut.push(m),
      stderr: (m) => err.push(m)
    });
    expect(runCode).toBe(ExitCode.Success);
    expect(err).toEqual([]);
    expect(runOut).toEqual([
      'Sum calculate: 30',
      'Scaled calculate: 90',
      'Taxed (module default): 118',
      'Local variable isolated: 0.5',
      'Factorial 5: 120',
      '[V0.2] Modules Ready',
      '[MOD] Lexora: total=40',
      'math | text-tools | main'
    ]);
  });

  it('hardens path resolution against URIs, UNC/drive paths, backslashes, special files, symlink aliases, and sibling prefixes', () => {
    const projectDir = makeTempProject({
      'sub/helper.lex': 'Define function id with x\nReturn x\nEnd\n',
      'a.lex': 'Say "INIT A"\nDefine function ping\nReturn "A"\nEnd\n',
      'b.lex': 'Import linked a from "link-a.lex"\nDefine function run_b\nReturn run linked a\'s ping\nEnd\n',
      'cyc_a.lex': 'Import cb from "link-cyc-b.lex"\nDefine function f\nReturn 1\nEnd\n',
      'cyc_b.lex': 'Import ca from "link-cyc-a.lex"\nDefine function g\nReturn 2\nEnd\n'
    });
    const siblingDir = `${projectDir}-evil`;
    tempDirs.push(siblingDir);
    fs.mkdirSync(siblingDir, { recursive: true });
    fs.writeFileSync(path.join(siblingDir, 'steal.lex'), 'Define function x\nReturn 1\nEnd\n', 'utf8');

    const checkUnsafe = (badPath: string) => {
      try {
        checkSource(createSourceFromText(`Import bad from "${badPath}"`, path.join(projectDir, 'main.lex')));
        expect.fail(`Expected unsafe path rejection for: ${badPath}`);
      } catch (err) {
        expect(err).toBeInstanceOf(LexoraIOError);
        expect((err as LexoraIOError).code).toBe('LEX-IO-005');
      }
    };

    checkUnsafe('C:\\\\windows\\\\evil.lex');
    checkUnsafe('C:/windows/evil.lex');
    checkUnsafe('\\\\\\\\server\\\\share\\\\evil.lex');
    checkUnsafe('\\\\etc\\\\passwd.lex');
    checkUnsafe('file:///etc/passwd.lex');
    checkUnsafe('file:/etc/passwd.lex');
    checkUnsafe('sub\\\\..\\\\..\\\\outside.lex');
    checkUnsafe('.');
    checkUnsafe('./');
    checkUnsafe('a\0b.lex');
    checkUnsafe(`../${path.basename(siblingDir)}/steal.lex`);

    // Embedded backslash separator & redundant `./` segments resolve cleanly inside root
    const { output: embeddedOut } = runSource(
      createSourceFromText(
        [
          'Import h1 from "sub\\\\helper.lex"',
          'Import h2 from "./sub/../sub/./helper.lex"',
          'Say "${run h1\'s id with 7} | ${run h2\'s id with 8}"'
        ].join('\n'),
        path.join(projectDir, 'main.lex')
      )
    );
    expect(embeddedOut).toEqual(['7 | 8']);

    // Symlink aliases inside permitted root: cached once & cycles through symlinks detected
    fs.symlinkSync(path.join(projectDir, 'a.lex'), path.join(projectDir, 'link-a.lex'));
    const { output: symlinkCacheOut } = runSource(
      createSourceFromText(
        [
          'Import direct from "a.lex"',
          'Import via_link from "link-a.lex"',
          'Import bmod from "b.lex"',
          'Say "${run direct\'s ping}-${run via_link\'s ping}-${run bmod\'s run_b}"'
        ].join('\n'),
        path.join(projectDir, 'main.lex')
      )
    );
    expect(symlinkCacheOut).toEqual(['INIT A', 'A-A-A']);

    // Broken symlink inside root rejected as LEX-IO-005
    fs.symlinkSync(path.join(projectDir, 'missing-target.lex'), path.join(projectDir, 'broken.lex'));
    checkUnsafe('broken.lex');

    // Circular import through symlink aliases caught as LEX-SEM-011
    fs.symlinkSync(path.join(projectDir, 'cyc_b.lex'), path.join(projectDir, 'link-cyc-b.lex'));
    fs.symlinkSync(path.join(projectDir, 'cyc_a.lex'), path.join(projectDir, 'link-cyc-a.lex'));
    try {
      checkSource(
        createSourceFromText('Import ca from "cyc_a.lex"\nSay run ca\'s f', path.join(projectDir, 'main.lex'))
      );
      expect.fail('Expected cycle via symlink');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-011');
      expect((err as LexoraSemanticError).message).toContain('Circular module import detected');
    }

    // Direct FileSystemModuleResolver.readSource checks containment & O_NOFOLLOW
    const resolver = new FileSystemModuleResolver(
      createSourceFromText('Say "hi"', path.join(projectDir, 'main.lex'))
    );
    expect(() =>
      resolver.readSource(path.join(siblingDir, 'steal.lex'), 'steal.lex')
    ).toThrowError(LexoraIOError);
    expect(() =>
      resolver.readSource(path.join(projectDir, 'link-a.lex'), 'link-a.lex')
    ).toThrowError(LexoraIOError);
    expect(() =>
      resolver.resolveImport(
        path.join(projectDir, 'main.lex'),
        'a\0b.lex',
        { filePath: 'main.lex', start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 10, offset: 9 } }
      )
    ).toThrowError(LexoraIOError);

    // Special FIFO file rejected safely without blocking when supported on POSIX
    if (process.platform !== 'win32') {
      const fifoPath = path.join(projectDir, 'pipe.lex');
      try {
        execFileSync('mkfifo', [fifoPath]);
        checkUnsafe('pipe.lex');
      } catch (err) {
        // Ignore only if `mkfifo` binary itself is unavailable
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          // no-op
        } else {
          throw err;
        }
      }
    }
  });

  it('supports custom ModuleResolver, isolates colliding module names, preserves deep-copy closure state, and runs V0.2 cross-feature combinations', () => {
    // 1. Custom virtual ModuleResolver
    const virtualFiles = new Map<string, string>([
      ['/virtual/main.lex', 'Import m from "mod.lex"\nSay run m\'s greet with "Virtual"\n'],
      ['/virtual/mod.lex', 'Define function greet with who = "World"\nReturn "Hi ${who}"\nEnd\n']
    ]);
    const virtualResolver: ModuleResolver = {
      rootDir: '/virtual',
      resolveEntry: () => ({ canonicalPath: '/virtual/main.lex', displayPath: 'main.lex' }),
      resolveImport: (_from, raw) => {
        const canonical = `/virtual/${raw}`;
        return { canonicalPath: canonical, displayPath: raw };
      },
      readSource: (canonical, display) =>
        createSourceFromText(virtualFiles.get(canonical)!, display)
    };
    const virtualRun = runSource(
      createSourceFromText(virtualFiles.get('/virtual/main.lex')!, '/virtual/main.lex'),
      { moduleResolver: virtualResolver }
    );
    expect(virtualRun.output).toEqual(['Hi Virtual']);

    // 2. Identical function/private names, failed dependency propagation, deep-copy state & V0.2 features across modules
    const dir = makeTempProject({
      'modA.lex': [
        'Remember secret as { mode: "alpha", count: 0 }',
        'Define function compute with x',
        '    Set secret\'s count to secret\'s count + x',
        '    Return secret',
        'End'
      ].join('\n'),
      'modB.lex': [
        'Import dep from "modA.lex"',
        'Remember secret as 500',
        'Define function compute with x, factor = 2',
        '    Remember idx as 0',
        '    Remember acc as 0',
        '    While idx is less than x',
        '        Add 1 to idx',
        '        If idx equals 2',
        '            Continue',
        '        End',
        '        If idx is greater than 4',
        '            Break',
        '        End',
        '        Add idx * factor to acc',
        '    End',
        '    Until idx is at least 6',
        '        Add 1 to idx',
        '    End',
        '    Remember ares as run dep\'s compute with 3',
        '    Return {',
        '        total: acc + secret + ares\'s count,',
        '        summary: "inner=\'${ares\'s mode}\', idx=${idx}"',
        '    }',
        'End'
      ].join('\n'),
      'main.lex': [
        'Import first from "modA.lex"',
        'Import second from "modB.lex"',
        'Remember first res as run first\'s compute with 10',
        'Set first res\'s mode to "MUTATED"',
        'Set first res\'s count to 999',
        'Remember fresh read as run first\'s compute with 5',
        'Remember nested res as run second\'s compute with',
        '    factor: 3,',
        '    x: 6',
        'Say "${fresh read\'s mode} | ${fresh read\'s count}"',
        'Say "${nested res\'s total} | ${nested res\'s summary}"'
      ].join('\n')
    });

    const { output } = runProjectFile(dir);
    // first: +10 -> 10, mutated copy doesn't leak; +5 -> 15; second calls first(+3) -> 18.
    // second loop: idx 1 (3), 2 (skip), 3 (9), 4 (12), 5 (break) => acc = 24; 24 + 500 + 18 = 542; until bumps idx -> 6
    expect(output).toEqual([
      'alpha | 15',
      '542 | inner=\'alpha\', idx=6'
    ]);

    // 3. Dependency failure during init aborts before dependent executes and avoids partial cache
    const failDir = makeTempProject({
      'bad_dep.lex': 'Say "BAD INIT"\nRemember boom as 10 / 0\nDefine function ok\nReturn 1\nEnd\n',
      'parent.lex': 'Import d from "bad_dep.lex"\nSay "SHOULD NOT RUN PARENT"\nDefine function p\nReturn run d\'s ok\nEnd\n',
      'main.lex': 'Import p from "parent.lex"\nSay run p\'s p\n'
    });
    const initLogs: string[] = [];
    try {
      runSource(readSourceFileSync(path.join(failDir, 'main.lex')), {
        output: (l) => initLogs.push(l)
      });
      expect.fail('Expected bad_dep runtime failure');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-001');
      expect((err as LexoraRuntimeError).format()).toContain('bad_dep.lex:2:');
    }
    expect(initLogs).toEqual(['BAD INIT']);
  });

  it('preserves synthetic inline file paths without imports, rejects unresolved direct AST calls, and sets CLI exit codes on multi-file errors', () => {
    // V0.1 regression: synthetic path with zero imports runs cleanly without probing filesystem
    expect(runText('Say "virtual ok"', '/nonexistent-dir/virtual.lex').output).toEqual([
      'virtual ok'
    ]);

    // Standalone SemanticAnalyzer / Interpreter explicitly reject unresolved Import / module access
    const impSrc = createSourceFromText('Import m from "math.lex"\nRun m\'s calc', 'direct.lex');
    const impProg = new Parser().parse(
      new SentenceNormalizer().normalize(new Lexer().tokenize(impSrc)),
      impSrc.filePath
    );
    expect(() => new SemanticAnalyzer().analyze(impProg)).toThrowError(LexoraSemanticError);
    expect(() => new Interpreter().execute(impProg)).toThrowError(LexoraRuntimeError);

    // Cross-module syntax, semantic, and runtime CLI exit codes + source highlights
    const errDir = makeTempProject({
      'syn_bad.lex': 'Define function f\n    Say add(1, 2)\nEnd\n',
      'sem_bad.lex': 'Define function f\n    Say (missing var)\nEnd\n',
      'run_bad.lex': 'Define function f\n    Say 10 / 0\nEnd\n',
      'main_syn.lex': 'Import s from "syn_bad.lex"\nRun s\'s f\n',
      'main_sem.lex': 'Import s from "sem_bad.lex"\nRun s\'s f\n',
      'main_run.lex': 'Import r from "run_bad.lex"\nRun r\'s f\n',
      'main_io.lex': 'Import x from "../outside.lex"\n'
    });

    const captureCli = (argv: string[]) => {
      const stdout: string[] = [];
      const stderr: string[] = [];
      const code = runCli(argv, {
        stdout: (m) => stdout.push(m),
        stderr: (m) => stderr.push(m)
      });
      return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
    };

    const synRes = captureCli(['check', path.join(errDir, 'main_syn.lex')]);
    expect(synRes.code).toBe(ExitCode.CompileError);
    expect(synRes.stderr).toContain('syn_bad.lex:2:');
    expect(synRes.stderr).toContain('Say add(1, 2)');

    const semRes = captureCli(['check', path.join(errDir, 'main_sem.lex')]);
    expect(semRes.code).toBe(ExitCode.CompileError);
    expect(semRes.stderr).toContain('sem_bad.lex:2:');
    expect(semRes.stderr).toContain('Say (missing var)');

    const runRes = captureCli(['run', path.join(errDir, 'main_run.lex')]);
    expect(runRes.code).toBe(ExitCode.RuntimeError);
    expect(runRes.stderr).toContain('run_bad.lex:2:');
    expect(runRes.stderr).toContain('Say 10 / 0');

    const ioRes = captureCli(['check', path.join(errDir, 'main_io.lex')]);
    expect(ioRes.code).toBe(ExitCode.UsageOrIOError);
    expect(ioRes.stderr).toContain('LEX-IO-005');
    expect(ioRes.stderr).toContain('Import x from "../outside.lex"');
  });
});
