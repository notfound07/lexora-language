import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { runText, LEXORA_VERSION } from '../../dist/index.js';

const cli = process.argv[2];
const shell = spawnSync('/bin/zsh',['-fc','lexora version'],{
  env:{...process.env,PATH:path.dirname(cli)+':'+process.env.PATH},encoding:'utf8',timeout:90000
});
assert.equal(shell.status,0,shell.stderr);
assert.equal(shell.stdout.trim(),'lexora '+LEXORA_VERSION);
const programs = readdirSync('examples', {recursive:true}).filter(f=>f.endsWith('.lex'));
for (const arch of ['arm64','x86_64']) {
  const run = (...args) => spawnSync('/usr/bin/arch', ['-'+arch,cli,...args], {encoding:'utf8', timeout:90000});
  const version = run('--version');
  if (version.status !== 0 && arch !== process.arch && /Bad CPU type|architecture/i.test(version.stderr)) {
    console.warn('Host cannot execute ' + arch + '. Test it on a supported Mac.');
    continue;
  }
  assert.equal(version.status,0,arch+' '+(version.error?.message || version.signal || version.stderr));
  assert.equal(version.stdout.trim(),'lexora '+LEXORA_VERSION);
  for (const f of programs) {
    const file = path.join('examples',f);
    const expected = runText(readFileSync(file,'utf8'),path.resolve(file)).output;
    for (const mode of ['check','run']) {
      const result=run(mode,file);
      assert.equal(result.status,0,file+' '+(result.error?.message || result.signal || result.stderr));
      if(mode==='run')assert.equal(result.stdout,expected.map(line=>line+'\n').join(''),file);
    }
  }
  assert.equal(run('run','no-such-program.lex').status,3);
  assert.equal(run('run','examples/lists-and-loops.lex','--max-loops=0').status,1);
  console.log(arch + ' packaged CLI verified on ' + programs.length + ' examples.');
}

