// Run the installed binary outside the checkout using paths containing spaces.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const [cli, cpu, runtime, editor] = process.argv.slice(2);
const expected = JSON.parse(readFileSync('package.json', 'utf8')).version;
const root = mkdtempSync(join(tmpdir(), 'Lexora installation '));
function execute(file, ...args) {
  return execFileSync(file, args, {encoding:'utf8', cwd:root, timeout:90000}).trim().replaceAll('\r\n','\n');
}
try {
  assert.equal(process.arch, cpu, 'Wrong Node architecture for this runner');
  assert.equal(execute(runtime, '-p', 'process.arch'), cpu, 'Wrong bundled runtime architecture');
  assert.match(readFileSync(editor, 'utf8'), /Lexora Studio/);
  assert.equal(execute(cli, 'version'), 'lexora ' + expected);
  const program = join(root, 'Hello Aman.lex');
  writeFileSync(program, 'my name is Aman\nSay my name\nSay run maximum with 7 along with 3\n');
  execute(cli, 'check', program);
  assert.equal(execute(cli, 'run', program), 'Aman\n7');
  assert.equal(execute(cli, 'run', resolve('examples/callbacks.lex')), '[3, 5, 7]\n[1, 2, 3]');
  const rows = execute(cli, 'run', resolve('projects/database/main.lex'),
    '--permissions=' + resolve('projects/database/access.json'));
  assert.deepEqual(JSON.parse(rows), [{id:1,title:'Learn Lexora'}]);
  console.log('Installed Lexora ' + expected + ' passed on ' + process.platform + ' ' + cpu);
} finally {
  rmSync(root, {recursive:true, force:true});
}
