import {it,expect,afterEach} from 'vitest';
import * as fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {runText,createHost,runCli} from '../../src/index.js';

const dirs:string[]=[];
function setup(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'lexora-host-'));
  dirs.push(root);
  const host=createHost({root,read:true,write:true,system:true,environment:['LEX_TEST_UNSET'],
    commands:{version:[process.execPath,'--version']}},['one','two']);
  return {root,run:(src:string)=>runText(src,'main.lex',host).output};
}
afterEach(()=>{for(const dir of dirs.splice(0))fs.rmSync(dir,{recursive:true,force:true});});
it('handles text, data, metadata, paths and the CLI policy',()=>{
  const {root,run}=setup();
  const code=[
    'Run create folder with "notes"',
    'note is run join path with notes, "a.txt"',
    'Run write file with note, Hello',
    'Run append file with note, "!"',
    'Run copy file with note, "b.txt"',
    'Say run read file with "b.txt"',
    'info is run file info with note',
    "Say info's size",
    'Say run list folder with notes',
    'Run write json with "a.json", {city: "Jaipur"}',
    'record is run read json with "a.json"',
    "Say record's city",
    'Run write csv with "a.csv", [["x,y","z"]]',
    'Say run read csv with "a.csv"',
    'temp is run temporary file',
    'Say run file exists with temp',
    'Say run arguments'
  ].join('\n');
  expect(run(code)).toEqual(['Hello!','6','["a.txt"]','Jaipur','[["x,y", "z"]]','true','["one", "two"]']);
  const file=path.join(root,'hello.lex'), policy=path.join(root,'access.json');
  fs.writeFileSync(file,'Say run read file with "b.txt"\nSay run arguments');
  fs.writeFileSync(policy,'{"root":".","read":true}');
  const output:string[]=[];const streams={stdout:s=>output.push(s),stderr:()=>{}};
  expect(runCli(['run',file],streams)).toBe(1);
  expect(runCli(['run',file,'--permissions='+policy,'--','hi'],streams)).toBe(0);
  expect(output).toEqual(['Hello!','["hi"]']);
});
it('denies traversal, hard and soft links, destructive access and secrets',()=>{
  const {root,run}=setup();
  fs.writeFileSync(path.join(root,'note'),'original');
  fs.symlinkSync(os.tmpdir(),path.join(root,'out'),'junction');
  for(const name of ['../other','/etc/passwd','out/a','a/../../b','C:/outside','CON','e:stream'])
    expect(()=>run('Say run read file with "'+name+'"')).toThrow();
  for(const code of ['Run write file with note, changed','Run delete file with note','Say run environment with PATH','Run system command with other'])
    expect(()=>run(code)).toThrow();
  expect(run('Say run read file with note')).toEqual(['original']);
  fs.linkSync(path.join(root,'note'),path.join(root,'link'));
  expect(()=>run('Say run read file with link')).toThrow(/Links/);
  expect(run('Say run system command with version')[0].trim()).toBe(process.version);
  expect(run('Say run environment with LEX_TEST_UNSET')).toEqual(['nothing']);
  expect(run('system is run system info\nSay system\'s platform')).toEqual([process.platform]);
});
it('supports specifically authorized moves, deletion and overwrites',()=>{
  const {root}=setup();
  const host=createHost({root,read:true,write:true,overwrite:true,delete:true});
  expect(runText('Run write file with a, one\nRun write file with a, two\nRun move file with a,b\nSay run read file with b\nRun delete file with b\nSay run file exists with b','a.lex',host).output).toEqual(['two','false']);
});
it('round trips CSV with newlines and quotes, dates and JSON',()=>{
  const source='data is [["a,b", "line\\nbreak", "a\\"b", ""]]\nc is run csv text with data\nresult is run parse csv with c\nSay data is result\nj is run json text with result\ncopy is run parse json with j\nSay data is copy\nd is run date parts with "2026-01-01"\nSay d\'s year';
  expect(runText(source).output).toEqual(['true','true','2026']);
  expect(()=>runText('Say run parse json with bad')).toThrow(/Invalid JSON/);
});
