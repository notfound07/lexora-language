import { it, expect } from 'vitest';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHost, loadPolicy, packages, runText } from '../../src/index.js';

const read = (file:string) => readFileSync(file,'utf8');
const manuals = ['README.md', ...readdirSync('docs').filter(name=>name.endsWith('.md')).map(name=>join('docs',name))];
const blocks=manuals.flatMap(file=>Array.from(read(file).matchAll(/^\x60{3}lex\r?\n([\s\S]*?)^\x60{3}/gm),
  (match,i)=>({file,example:i+1,program:match[1]!})));

it('keeps the example collection in the manuals',()=>expect(blocks.length).toBeGreaterThanOrEqual(22));
it.each(blocks)('runs $file example $example', ({program})=>{
  runText(program,resolve('guide.lex'));
});

function project(name:string,verify:(root:string)=>void) {
  const root=mkdtempSync(join(tmpdir(),'lexora-doc-'));
  try {
    cpSync(join('projects',name),root,{recursive:true});
    verify(root);
  } finally { rmSync(root,{recursive:true,force:true}); }
}

it('runs the file tutorial in a fresh project',()=>project('data',root=>{
  const host=createHost(loadPolicy(join(root,'access.json')));
  const main=join(root,'main.lex');
  try {
    expect(runText(read(main), main, {registry:host.registry}).output).toEqual(['Hello Lexora']);
    expect(JSON.parse(read(join(root,'greeting.json')))).toEqual({message:'Hello Lexora'});
  } finally { host.close(); }
}));

it('publishes, restores and runs the package tutorial',()=>project('packages',root=>{
  const registry='--registry='+join(root,'registry');
  packages(['publish',registry],join(root,'mathkit'));
  const demo=join(root,'demo');
  packages(['install',registry],demo);
  const main=join(demo,'main.lex');
  expect(runText(read(main),main).output).toEqual(['42']);
}));


it('documents every registered operation with its exact input names',()=>{
  const host=createHost();
  try {
    const reference=read('docs/standard-library.md');
    for(const {name,params} of host.registry.listAll()){
      expect(reference).toContain('| '+name+' | '+(params.join(', ')||'—')+' |');
    }
  } finally { host.close(); }
});
