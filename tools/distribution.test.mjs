import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {LEXORA_VERSION as version,packages,runText} from '../dist/index.js';
const root=resolve('releases/v'+version+'-preview/site');
const stage=mkdtempSync(join(tmpdir(),'lexora-site-'));
try{
  packages(['init','demo'],stage);
  packages(['install','mathkit@1.0.0','--registry='+root+'/registry'],stage);
  const entry=join(stage,'main.lex');
  const demo=readFileSync('projects/packages/demo/main.lex','utf8');
  writeFileSync(entry,demo);
  assert.deepEqual(runText(demo,entry).output,['42']);
}finally{rmSync(stage,{recursive:true,force:true});}
const file=resolve('desktop/build/vsix/extension/check.cjs');
for(const workerData of ['Say 1','If true']){
  const worker=new Worker(file,{workerData});
  const [result]=await once(worker,'message');
  assert.equal(result.code,workerData==='Say 1'?0:2);
  await worker.terminate();
}
const html=readFileSync(root+'/index.html','utf8');
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
assert.equal(scripts.length,2);
const controls={};
const element=()=>({children:[],value:'',append(node){this.children.push(node);},setAttribute(){},replaceChildren(){this.children=[];}});
for(const [,id] of html.matchAll(/ id="([^"]+)"/g))controls[id]=element();
const ctx=vm.createContext({location:{protocol:'file:'},document:{getElementById:id=>controls[id],createElement:element},clearTimeout});
for(const script of scripts)vm.runInContext(script,ctx);
const engine=vm.createContext({self:{}});
vm.runInContext(vm.runInContext('workerSource',ctx),engine);
const lessons=vm.runInContext('lessons',ctx);
for(const [i,button] of controls.choices.children.entries()){
  button.onclick();
  let result;
  engine.self.postMessage=data=>result=data;
  engine.self.onmessage({data:{source:controls.source.value}});
  assert.equal(result.code,0,result.error);
  assert.equal(result.lines.join('\n'),lessons[i][4]);
}
assert.equal(controls.assets.children.length,9);
assert.equal(controls.assets.children[0].href,'../Lexora-Studio-Windows.zip');
assert.ok(controls.assets.children.every(a=>a.href.startsWith('.')));
for(const id of Object.keys(controls))controls[id]=element();
const hosted=vm.createContext({location:{protocol:'https:',href:'https://example.org/lexora/'},URL,navigator:{},document:ctx.document,clearTimeout});
for(const script of scripts)vm.runInContext(script,hosted);
assert.equal(controls.assets.children.length,10);
assert.equal(controls.assets.children.filter(a=>a.href.endsWith('.exe')).length,2);
assert.equal(controls.assets.children.filter(a=>a.href.includes('/download/v'+version+'-preview/')).length,9);
assert.match(controls.catalog.children[0].children[0].textContent,/example.org\/lexora\/registry/);
assert.equal(controls.catalog.children.length,1);
console.log('Registry install, editor worker, five embedded lessons and download list passed.');
