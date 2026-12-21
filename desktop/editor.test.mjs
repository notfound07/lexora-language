// Test the editor's state and host protocol without requiring a display.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('build/Lexora.html',import.meta.url),'utf8');
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
assert.equal(scripts.length,2);
const controls=new Map();
class Control {
  children=[];
  style={};
  value='';
  selectionStart=0;
  addEventListener(event,fn){ this['on'+event]=fn; }
  focus(){}
  setAttribute(){}
  setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
  click(){this.onclick();}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  querySelector(){return new Control();}
}
for(const [,id] of html.matchAll(/ id="([^"]+)"/g)) controls.set(id,new Control());
const get = id=>{
  assert.ok(controls.has(id),'Missing control '+id);
  return controls.get(id);
};
const messages=[];
const blobs=new Map();
class TestWorker {
  constructor(url) {
    this.ctx=vm.createContext({self:{postMessage:data=>this.onmessage({data})}});
    vm.runInContext(blobs.get(url),this.ctx);
  }
  postMessage(data){
    queueMicrotask(()=>{if(!this.closed)this.ctx.self.onmessage({data});});
  }
  terminate(){this.closed=true;}
}
const context=vm.createContext({
  navigator:{platform:'MacIntel'},
  window:{webkit:{messageHandlers:{lexora:{postMessage:m=>messages.push(m)}}}},
  document:{
    getElementById:get,createElement:()=>new Control(),createElementNS:()=>new Control(),
    querySelectorAll:()=>[],addEventListener(){},documentElement:{classList:{toggle(){}}}
  },
  Worker:TestWorker,Blob:class {constructor(parts){this.text=parts.join('');}},
  URL:{createObjectURL(blob){blobs.set('test',blob.text);return 'test';},revokeObjectURL(url){blobs.delete(url);}},
  confirm:()=>false,matchMedia:()=>({matches:false}),performance,clearTimeout,setTimeout
});
for(const script of scripts)vm.runInContext(script,context);
const {studio}=context.window;
const input=get('code');
const edit=source=>{input.value=source;input.oninput();};
const output=()=>get('output').textContent;
await Promise.resolve();
assert.equal(messages.at(-1).type,'ready');
assert.equal(output(),'Hello, Aman!\napples\noranges\nI can write Lexora\nI can write Lexora');
assert.equal(get('samples').children.length,9);
for(const item of get('samples').children){
  item.click(); studio.command('run'); await Promise.resolve();
  assert.equal(get('result').className,'good',output());
}
studio.command('new');
edit('my name is Aman\nSay my name');
studio.command('new');
assert.equal(input.value,'my name is Aman\nSay my name','Cancelled discard should keep the current file.');
studio.command('check');await Promise.resolve();
assert.equal(output(),'Syntax and semantic checks passed.');
studio.command('run');await Promise.resolve();
assert.equal(output(),'Aman');
studio.command('save');
const request=messages.at(-1);
assert.equal(request.type,'save');
studio.saved('First.lex',request.source,'id');
assert.equal(get('dirty').hidden,true);
studio.project([{name:'app/main.lex',saved:'Say 1',nativeId:'sub'}]);
edit('Say 42');
studio.command('save');
assert.equal(messages.at(-1).id,'sub');
studio.saved('main.lex',input.value,'sub');
assert.equal(get('filename').textContent,'app/main.lex');
edit('Say 1\nSay 3 / 0');
studio.command('run');await Promise.resolve();
assert.equal(get('result').className,'bad');
get('goto').click();
assert.equal(input.value.slice(input.selectionStart,input.selectionEnd),'Say 3 / 0');
studio.command('run');studio.command('stop');await Promise.resolve();
assert.equal(get('result').textContent,'Stopped');
console.log('Editor state tests passed for examples, commands, discard, save, projects, error location and stop.');

studio.saved('main.lex',input.value,'sub');
studio.project([{name:'main.lex',saved:'Say first',nativeId:'file1'},{name:'other.lex',saved:'Say second',nativeId:'file2'}]);
get('files').children.at(-1).click();
edit('Say other change');
get('files').children[0].click();
assert.equal(input.value,'Say first');
assert.equal(get('tabs').children.length,2);
get('tabs').children[1].children[0].click();
assert.equal(input.value,'Say other change');
edit('If true\nSay apple\nEnd');
get('format').click();assert.equal(input.value,'If true\n    Say apple\nEnd');
get('search').value='apple';get('replacement').value='mango';get('replace').click();
assert.equal(input.value,'If true\n    Say mango\nEnd');
get('debug').click();await Promise.resolve();
assert.equal(get('nextStep').hidden,false);get('nextStep').click();
assert.match(get('state').textContent,/Trace 1/);
edit('Rep');input.setSelectionRange(3,3);get('complete').click();
get('suggestions').children[0].click();assert.equal(input.value,'Repeat 3 times');
get('command').value='lexora version';
get('commandbar').onsubmit({preventDefault(){}});
assert.match(output(),/^lexora \d/);
get('packages').click();
assert.match(output(),/Manage dependencies/);
get('autosave').checked=true;get('autosave').onchange();
edit('Say autosave');await new Promise(resolve=>setTimeout(resolve,1100));
const auto=messages.at(-1);
assert.equal(auto.type,'save');assert.equal(auto.id,'file2');
get('files').children[0].click();studio.saved('other.lex',auto.source,'file2',auto.ticket);
assert.equal(input.value,'Say first');
assert.equal(get('dirty').hidden,true);
// A delayed Save As response must stay with the originating workspace.
studio.command('saveas');
const pendingCopy=messages.at(-1);
assert.equal(pendingCopy.type,'save');
studio.project([{name:'main.lex',saved:'Say replacement',nativeId:'new-main'}]);
studio.saved('copy.lex',pendingCopy.source,'old-copy',pendingCopy.ticket);
assert.equal(input.value,'Say replacement');
assert.equal(get('files').children.length,1,'An earlier project must not add files to this workspace');
console.log('Studio tabs, draft preservation, formatting, replacement, completion, trace, terminal, packages and auto-save passed.');

get('autosave').checked=false;get('autosave').onchange();
edit('Say "oops');
await new Promise(resolve=>setTimeout(resolve,520));
assert.equal(get('diagnostic').hidden,false);
assert.match(get('state').textContent,/LEX-SYN/);
edit('Say run squ');input.setSelectionRange(11,11);get('complete').click();
get('suggestions').children[0].click();
assert.equal(input.value,'Say run square root with ');
edit('Say 42');
await new Promise(resolve=>setTimeout(resolve,520));
assert.equal(get('diagnostic').hidden,true);
assert.equal(get('state').textContent,'Checked');
console.log('Live diagnostics and phrase completion passed.');
