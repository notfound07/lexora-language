import {it,expect,describe} from 'vitest';

import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {runText,createHost,LexoraError,LEXORA_VERSION} from '../../src/index.js';
import {formatSource} from '../../src/tooling/format.js';
import {completions} from '../../src/tooling/completions.js';

const baseline:Record<string,string[]>=JSON.parse(readFileSync('tests/integration/preview-090.json','utf8'));
describe('0.9.0 compatibility (97f7cae)',()=>{
  for(const [file,output] of Object.entries(baseline))it(file,()=>{
    const path='examples/'+file;
    const source=readFileSync(path,'utf8');
    const expected=output.map(line=>line==='Current version: 0.9.0'?'Current version: '+LEXORA_VERSION:line);
    expect(runText(source,path).output).toEqual(expected);
    const formatted=formatSource(source);
    expect(formatSource(formatted)).toEqual(formatted);
    expect(runText(formatted,path).output).toEqual(expected);
  });
});
it('checks symbolic and word precedence with nested, signed and zero operands',()=>{
  for(let a=-4;a<=4;a++)for(let b=0;b<5;b++){
    const out=runText('Say '+a+' + '+b+' * 3\nSay ('+a+' plus '+b+') times 3').output;
    expect(out).toEqual([String(a+b*3),String((a+b)*3)]);
  }
});
it.each(['Say (1 +','Say "oops','If true\nSay 2','Repeat 4 times','Say [3,','For i from 0','End if','Define function f'])('returns located language errors for %s',source=>{
  try { runText(source); expect.fail('expected a diagnostic'); }
  catch(e){expect(e).toBeInstanceOf(LexoraError);expect((e as LexoraError).span?.start.line).toBeGreaterThan(0);}
});
it('retains snapshot semantics across append, reverse and nested copies',()=>{
  expect(runText('items is [[1],[2]]\nFor each x in reversed items\nAdd 3 to x\nAdd x to items\nSay x\nEnd\nSay items').output)
    .toEqual(['[2, 3]','[1, 3]','[[1], [2], [2, 3], [1, 3]]']);
});
it('suggests useful corrections for exhausted budgets',()=>{
  try {runText('Say 1','<inline>',{maxSteps:0});expect.fail();}
  catch(e){expect((e as LexoraError).format()).toContain('Try a smaller input');}
});
it.each([{read:'false'},{listen:1},{origins:'localhost'},{environment:'USER'},{commands:{x:1}},{requestsPerMinute:-1}])('rejects malformed settings %j',policy=>{
  expect(()=>createHost(policy as never)).toThrow(/policy/);
});
it('offers completions with precise replacement bounds',()=>{
  const source='Say run squ';
  const result=completions(source,source.length);
  expect(result.start).toBe(4);
  expect(result.options).toContain('run square root with ');
});
const cli=(args:string[],input='')=>spawnSync(process.execPath,['dist/cli/bin.js',...args],{encoding:'utf8',input,timeout:5000});
it('executes only new cells, preserves bindings on syntax errors and resets on request',()=>{
  const r=cli(['repl'],'Say "once"\nx is 5\nSay "bad\n.begin\nRepeat 2 times\nSay x\nEnd\n.end\n.reset\nx is 7\n= x plus 2\n.exit\n');
  expect(r.status).toBe(0);
  expect(r.stderr).toContain('LEX-SYN');
  expect(r.stdout.trim().split(/\r?\n/)).toEqual(['once','5','5','9']);
});
it('pauses before output and quits without executing the stopped line',()=>{
  const r=cli(['debug','examples/english-functions.lex','--break=3'],'step\nquit\n');
  expect(r.status).toBe(0);expect(r.stderr).toContain('.lex:4');expect(r.stdout).toBe('');
});
it('continues from breakpoints to normal exit',()=>{
  const r=cli(['debug','examples/english-functions.lex','--break=4'],'continue\n');
  expect(r.status).toBe(0);expect(r.stdout.trim()).toContain('20');
});
it('prints formatted source',()=>{
  const r=cli(['format','examples/ranges.lex']);
  expect(r.status).toBe(0);expect(r.stdout).toContain('        Say Perfect');
});
