import { afterEach, it, expect } from 'vitest';
import * as fs from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { packages } from '../../src/index.js';
import { satisfies } from '../../src/packages/resolve.js';

const roots:string[]=[];
const cli=resolve('dist/cli/bin.js');
const run=promisify(execFile);
function fixture(){
  const root=fs.mkdtempSync(join(tmpdir(),'lexora-pm-'));
  roots.push(root);
  const registry=join(root,'registry'), flag='--registry='+registry;
  const app=join(root,'app');
  fs.mkdirSync(app);
  packages(['init'],app);
  const invoke=(...args:string[])=>packages([...args,flag],app);
  function source(name:string,version='1.0.0',dependencies:Record<string,string>={}){
    const dir=join(root,name);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(join(dir,'lexora.json'),JSON.stringify({name,version,dependencies}));
    fs.writeFileSync(join(dir,'main.lex'),'Define function greet\nReturn "Hello '+version+'"\nEnd\n');
    return dir;
  }
  function publish(name:string,version?:string,deps?:Record<string,string>){
    return packages(['publish',flag],source(name,version,deps));
  }
  return {root,app,registry,invoke,source,publish};
}
afterEach(()=>{for(const root of roots.splice(0))fs.rmSync(root,{recursive:true,force:true});});
it('installs a real module, pins versions, upgrades, reinstalls offline, uninstalls',async()=>{
  const {app,registry,invoke,publish}=fixture();
  publish('greetings');publish('extra','0.1.0',{greetings:'^1.0.0'});
  expect(invoke('search','greet')).toEqual(['greetings@1.0.0']);
  invoke('install','extra');
  const lock=fs.readFileSync(join(app,'lexora.lock'),'utf8');
  expect(invoke('list')).toEqual(['extra@0.1.0','greetings@1.0.0']);
  publish('greetings','1.10.0');
  publish('greetings','1.9.0');
  invoke('install');
  expect(fs.readFileSync(join(app,'lexora.lock'),'utf8')).toBe(lock);
  invoke('update');
  expect(invoke('list')).toContain('greetings@1.10.0');
  fs.renameSync(registry,registry+'-offline');
  fs.rmSync(join(app,'lexora_modules'),{recursive:true});
  invoke('install','--offline');
  fs.writeFileSync(join(app,'main.lex'),'Import lib from "lexora_modules/greetings/main.lex"\nSay run lib\'s greet');
  expect((await run(process.execPath,[cli,'run','main.lex'],{cwd:app})).stdout.trim()).toBe('Hello 1.10.0');
  invoke('uninstall','extra','--offline');
  expect(invoke('list')).toEqual([]);
});
it('installs local folders and preserves edited files',()=>{
  const {app,invoke,source}=fixture();
  source('local');
  invoke('install','../local');
  const edited=join(app,'lexora_modules/local/main.lex');
  fs.writeFileSync(edited,'Say my work');
  expect(()=>invoke('uninstall','local')).toThrow(/Preserve/);
  expect(fs.readFileSync(edited,'utf8')).toBe('Say my work');
});
it('rejects scripts, traversal, links and malicious archives even if their digest matches',()=>{
  const {app,invoke,source,registry,root}=fixture();
  const dir=source('bad');
  for(const extra of [{files:['../x.lex']},{files:['C:/x.lex']},{files:['nul.lex']},{scripts:{install:'anything'}}]){
    fs.writeFileSync(join(dir,'lexora.json'),JSON.stringify({name:'bad',version:'1.0.0',...extra}));
    expect(()=>invoke('install',dir)).toThrow();
  }
  fs.mkdirSync(registry);
  const bytes=JSON.stringify({manifest:{name:'bad',version:'1.0.0',files:['../../x.lex']},sources:{'../../x.lex':'Say bad'}});
  fs.writeFileSync(join(registry,'bad-1.0.0.json'),bytes);
  fs.writeFileSync(join(registry,'index.json'),JSON.stringify([{name:'bad',version:'1.0.0',integrity:createHash('sha256').update(bytes).digest('hex')}]));
  expect(()=>invoke('install','bad')).toThrow(/Unsafe/);
  expect(fs.existsSync(join(app,'x.lex'))).toBe(false);
  fs.symlinkSync(root,join(app,'lexora_modules'),'junction');
  expect(()=>invoke('install')).toThrow(/directory/);
});
it('refuses corrupt cache and registry substitution',()=>{
  const {app,invoke,registry,publish}=fixture();
  publish('book');
  expect(()=>publish('book')).toThrow(/already/);
  invoke('install','book');
  const file=join(app,'lexora.lock');
  const [entry]=JSON.parse(fs.readFileSync(file,'utf8'));
  fs.writeFileSync(join(app,'.lexora/cache',entry.integrity+'.json'),'{}');
  expect(()=>invoke('install','--offline')).toThrow(/Integrity/);
  fs.writeFileSync(join(registry,'index.json'),JSON.stringify([{...entry,integrity:'a'.repeat(64)}]));
  expect(()=>invoke('update')).toThrow(/Integrity/);
  expect(invoke('list')).toEqual(['book@1.0.0']);
});
it('detects cycles, unsatisfiable versions and backtracks through compatible releases',()=>{
  const {publish,invoke}=fixture();
  publish('left','1.0.0',{right:'*'});publish('right','1.0.0',{left:'*'});
  expect(()=>invoke('install','left')).toThrow(/cycle/);
  publish('core');publish('core','2.0.0');
  publish('a','1.0.0',{core:'^1.0.0'});publish('b','1.0.0',{core:'2.0.0'});
  publish('bundle','1.0.0',{a:'*',b:'*'});
  expect(()=>invoke('install','bundle')).toThrow(/conflict/);
  publish('a','1.1.0',{core:'2.0.0'});
  publish('a','1.2.0',{core:'1.0.0'});
  expect(invoke('install','bundle')).toContain('a@1.1.0');
  expect(satisfies('0.2.9','^0.2.1')).toBe(true);
  expect(satisfies('0.3.0','^0.2.1')).toBe(false);
  expect(satisfies('2.2.1','~2.1.0')).toBe(false);
});
it('installs from a read-only HTTP registry on loopback through the real CLI',async()=>{
  const {app,publish,registry}=fixture();
  publish('remote');
  const server=createServer((req,res)=>{
    const name=req.url?.slice(1);
    if(name!=='index.json'&&name!=='remote-1.0.0.json'){res.writeHead(404);res.end();return;}
    res.end(fs.readFileSync(join(registry,name)));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const url='http://127.0.0.1:'+server.address().port;
    const result=await run(process.execPath,[cli,'install','remote','--registry='+url],{cwd:app,timeout:12000});
    expect(result.stdout).toContain('remote@1.0.0');
    expect(()=>packages(['publish','--registry='+url],app)).toThrow(/local registry/);
  }finally{server.closeAllConnections();server.close();}
},15000);
