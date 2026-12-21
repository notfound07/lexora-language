'use strict';

const $ = id => document.getElementById(id);
const editor = $('code');
const mac = /Mac/.test(navigator.platform);
const host = window.webkit?.messageHandlers?.lexora;
const mod = mac ? '⌘' : 'Ctrl+';
const shapes = {
  plus:'M12 5v14M5 12h14',
  folder:'M2 8V5h8l3 3h9v12H2zM2 10h20',
  save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 20v-7h9v7',
  play:'M7 4l13 8-13 8z',stop:'M5 5h14v14H5z',
  check:'M20 12a8 8 0 1 1-5-7.4M9 11l3 3 9-10',
  code:'M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
  book:'M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15',
  terminal:'M3 6l6 6-6 6m9 0h9', moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z',
  sun:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  keys:'M2 5h20v14H2zM6 9h1m3 0h1m3 0h1m3 0h1M8 14h8',
  copy:'M8 8h12v13H8zM4 16V3h12',clear:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
};
function icon(type) {
  const s = document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('viewBox','0 0 24 24');
  s.setAttribute('aria-hidden','true');
  const p = document.createElementNS(s.namespaceURI,'path');
  for (const [k,v] of Object.entries({d:shapes[type],fill:['play','stop'].includes(type)?'currentColor':'none',stroke:'currentColor','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round'})) p.setAttribute(k,v);
  s.append(p);
  return s;
}
document.querySelectorAll('[data-icon]').forEach(el=>el.prepend(icon(el.dataset.icon)));
$('run').querySelector('kbd').textContent = mac ? '⌘↵' : 'Ctrl+↵';
$('version').textContent = 'Lexora ' + bundle.version + '  ·  Preview';
const entries = new Map(), tabs=new Set();
const connected = window.location?.hostname==='127.0.0.1' && /^#[0-9a-f]{64}$/.test(window.location.hash);
const projectKey=connected?window.location.hash.slice(1):'';
const prefs={spaces:4,font:15,duration:10,autosave:false};
let events=[],step=0,autoTimer,diagnostic=0,projectBusy=false,serving=false;
const pendingSaves=new Map();
let saveSerial=0;
async function projectRequest(action,arg='',source){
  const response=await fetch('/project',{method:'POST',headers:{'Content-Type':'application/json','X-Lexora-Project':projectKey},
    body:JSON.stringify({action,arg,source})});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Project command failed.');
  return result;
}
let active, worker, timer, sequence = 0;
function status(text) { $('state').textContent = text; }
function showError(e) {
  if(e.name === 'AbortError') return;
  status(e.message || String(e));
  $('output').textContent = e.message || String(e);
  $('output').className='bad';
}
function send(type, data={}) { host?.postMessage({type, ...data}); }
function dirty() { return active && editor.value !== active.saved; }
function unsaved(doc){return doc?.draft!==undefined && doc.draft!==doc.saved;}
function hasChanges(){return [...entries.values()].some(unsaved);}
function modified() {
  active.draft=editor.value;
  $('dirty').hidden = !dirty();
  document.title = (dirty()?'• ':'') + active.name + ' — Lexora Studio';
  send('edited',{dirty:hasChanges()});
}
const escapeHtml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const pattern = /#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:say|show|print|tell me|display|if|else|otherwise|then|end|remember|create|let|set|change|update|return|give back|define|function|called|that accepts|run|call|import|for each|in|repeat|times|while|until|match|when|constant|remaining|named|taking|returning|reversed|step|for|and|or|not|is|at least|at most|greater than|less than|equals|as|plus|minus|divided by|joined with|a list of|the length of|contains|true|false|nothing|break|continue|increase|decrease|add|to|from|with|by)\b|\b\d+(?:\.\d+)?\b|==|!=|>=|<=|[=+*/><-]/gi;
function paint() {
  let html='', last=0;
  const source=editor.value;
  for (const match of source.matchAll(pattern)) {
    const s=match[0], c=s[0];
    const type = c==='#'?'comment':(c==='"'||c==="'")?'str':/\d/.test(c)?'num':'kw';
    html+=escapeHtml(source.slice(last,match.index))+'<span class="'+type+'">'+escapeHtml(s)+'</span>';
    last=match.index+s.length;
  }
  $('highlight').innerHTML = html + escapeHtml(source.slice(last)) + '\n';
  $('gutter').textContent = source.split('\n').map((_,i)=>i+1).join('\n')+'\n';
  position();
  modified();
}
function position() {
  const before=editor.value.slice(0,editor.selectionStart);
  const line=before.split('\n').length;
  $('position').textContent='Ln '+line+', Col '+(before.length-before.lastIndexOf('\n'));
  $('activeLine').style.top=(16+26*(line-1)-editor.scrollTop)+'px';
  $('diagnostic').hidden=!diagnostic;
  if(diagnostic)$('diagnostic').style.top=(16+26*(diagnostic-1)-editor.scrollTop)+'px';
  $('highlight').scrollTop=editor.scrollTop;
  $('highlight').scrollLeft=editor.scrollLeft;
  $('gutter').scrollTop=editor.scrollTop;
}
let lintTimer, lintWorker;
function cancelLint(){
  clearTimeout(lintTimer);
  lintWorker?.terminate();
  lintWorker=null;
}
function projectFiles(){
  if(!active.project)return {};
  return Object.fromEntries([...entries].filter(([,doc])=>doc.project).map(([name,doc])=>[name,doc.draft??doc.saved]));
}
function scheduleLint(){
  cancelLint();
  if(active.connected || editor.value.length>262144)return;
  lintTimer=setTimeout(()=>{
    const url=URL.createObjectURL(new Blob([bundle.worker],{type:'text/javascript'}));
    try{
      const job=lintWorker=new Worker(url);
      job.onmessage=({data})=>{
        if(job!==lintWorker)return;
        cancelLint();
        diagnostic=data.line||0;
        position();
        status(data.error ? data.error.split('\n').slice(0,2).join(' ') : 'Checked');
      };
      job.onerror=()=>{if(job===lintWorker)cancelLint();};
      job.postMessage({mode:'check',source:editor.value,name:active.name,files:projectFiles()});
      lintTimer=setTimeout(cancelLint,3000);
    }finally{URL.revokeObjectURL(url);}
  },400);
}
editor.addEventListener('input',()=>{
  if(worker)stop();resetTrace();paint();list();status('Editing');$('goto').hidden=true;
  $('suggestions').hidden=true;
  scheduleLint();
  clearTimeout(autoTimer);
  const doc=active;
  if(prefs.autosave && (doc.handle||doc.nativeId||doc.connected) && !doc.name.startsWith('lexora_modules/')){
    autoTimer=setTimeout(()=>{ if(active===doc && dirty())save(); },1000);
  }
});
document.addEventListener('selectionchange',position);
editor.addEventListener('scroll',position);
editor.addEventListener('keydown',e=>{
  if(e.key==='Tab' && !e.shiftKey) {e.preventDefault();document.execCommand('insertText',false,' '.repeat(prefs.spaces));}
  if(e.key==='Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    const line=editor.value.slice(0,editor.selectionStart).split('\n').pop();
    const indent=line.match(/^\s*/)[0]+(/^\s*(if|else|otherwise|match|when|for|repeat|until|while|(?:define|create) (?:a )?function)\b/i.test(line)?' '.repeat(prefs.spaces):'');
    if(indent){e.preventDefault();document.execCommand('insertText',false,'\n'+indent);}
  }
});
function finish(text,kind='') {
  worker?.terminate(); worker=null; clearTimeout(timer);
  $('run').hidden=false;$('stop').hidden=!serving;$('check').disabled=false;
  $('result').textContent=text;$('result').className=kind;
}
function stop() {
  if(serving||projectBusy){
    projectRequest('stop').catch(showError);serving=false;projectBusy=false;
    finish('Stopped');status('Stopped');
  }
  if(worker){finish('Stopped');status('Stopped');}
}
function resetTrace(){
  events=[];step=0;diagnostic=0;
  $('prevStep').hidden=$('nextStep').hidden=$('diagnostic').hidden=true;
}
function clear() { resetTrace(); $('output').textContent='';$('output').className='';$('goto').hidden=true;$('result').textContent=''; }
function execute(mode) {
  cancelLint();
  if(connected && active.connected && mode!=='trace')return projectCommand(mode,active.name);
  stop();clear();
  const start=performance.now();
  $('run').hidden=true;$('stop').hidden=false;$('check').disabled=true;
  $('result').textContent=mode==='check'?'Checking…':'Running…';
  const url=URL.createObjectURL(new Blob([bundle.worker],{type:'text/javascript'}));
  try {
    worker=new Worker(url);
    worker.onmessage=({data})=>{
      const ms=Math.max(1,Math.round(performance.now()-start));
      finish(data.code?'Error':(mode==='check'?'Checked':'Finished')+' · '+ms+' ms',data.code?'bad':'good');
      $('output').textContent=[...data.lines,...(data.error?[data.error]:[])].join('\n');
      $('output').className=data.code?'bad':'';
      $('log').scrollTop=0;
      if(data.trace?.length){
        events=data.trace;step=-1;
        $('prevStep').hidden=$('nextStep').hidden=false;
        $('result').textContent=data.profile.steps+' steps · '+data.profile.calls+' calls';
      }
      if(data.line){
        diagnostic=data.line;position();
        $('goto').textContent='Go to line '+data.line;
        $('goto').hidden=false;
        $('goto').onclick=()=>{
          const lines=editor.value.split('\n'), i=data.line-1;
          const offset=lines.slice(0,i).reduce((n,s)=>n+s.length+1,0);
          editor.focus();editor.setSelectionRange(offset,offset+(lines[i]?.length||0));
          editor.scrollTop=Math.max(0,i*26-52);position();
        };
      }
      status(data.code?'Check the highlighted error':'Ready');
    };
    worker.onerror=()=>{finish('Error','bad');showError(new Error('The interpreter could not start. Reopen Lexora Studio.'));};
    worker.postMessage({mode,source:editor.value,name:active.name,files:projectFiles()});
    timer=setTimeout(()=>{finish('Stopped','bad');status('Execution time limit reached.');},prefs.duration*1000);
  } catch(e){finish('Error','bad');showError(e);}
  finally {URL.revokeObjectURL(url);}
}
function button(container,text,action,symbol,selected=false) {
  const b=document.createElement('button'), label=document.createElement('span');
  label.textContent=text;b.append(icon(symbol),label);b.title=text;b.onclick=action;
  if(selected) b.className='selected';
  container.append(b);
}
function list(){
  $('files').replaceChildren();
  for(const [name,doc] of entries)button($('files'),(unsaved(doc)?'• ':'')+name,()=>activate(doc),'code',doc===active);
  $('tabs').replaceChildren();
  for(const doc of tabs){
    const tab=document.createElement('button'),x=document.createElement('button');
    tab.textContent=(unsaved(doc)?'• ':'')+doc.name.split('/').pop();tab.title=doc.name;
    tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(doc===active));
    tab.onclick=()=>activate(doc);x.textContent='×';x.title='Close '+doc.name;x.onclick=()=>closeTab(doc);
    const pair=document.createElement('div');pair.className=doc===active?'open':'';pair.append(tab,x);$('tabs').append(pair);
    if(doc===active)pair.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }
}
function permit(){return !hasChanges()||confirm('Discard unsaved edits in the workspace?');}
function closeTab(doc){
  if(unsaved(doc)&&!confirm('Discard edits to '+doc.name+'?'))return;
  tabs.delete(doc);doc.draft=doc.saved;
  if(!doc.project)entries.delete(doc.name);
  if(active===doc){
    const next=[...tabs].at(-1)||entries.values().next().value;
    if(next)activate(next,true);
    else openDocument('Untitled.lex','');
  }else{list();modified();}
}
function activate(doc,force=false) {
  cancelLint();
  if (!force && active===doc) return;
  if(active && active!==doc){active.cursor=editor.selectionStart;active.offset=editor.scrollTop;}
  if(worker)stop();
  clear();active=doc;tabs.add(doc);
  $('filename').textContent=doc.name;
  editor.value=doc.draft??doc.saved;editor.scrollTop=doc.offset||0;editor.scrollLeft=0;editor.setSelectionRange(doc.cursor||0,doc.cursor||0);
  list();paint();editor.focus();status('Ready');
}
function openDocument(name,source,handle=null,nativeId=null){
  const previous=entries.get(name);
  if(previous && unsaved(previous) && !confirm('Replace your edited '+name+'?'))return;
  if(previous?.project){status('A project file already has this name.');activate(previous);return;}
  if(previous)tabs.delete(previous);
  const doc={name,saved:source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'),handle,nativeId};

  entries.set(name,doc);activate(doc,true);
}
function openProject(docs,approved=false) {
  if(!docs.length) return showError(new Error('Choose a folder that contains .lex files.'));
  if(!approved&&!permit())return;
  entries.clear();tabs.clear();
  for (const doc of docs)entries.set(doc.name,{...doc,project:true,saved:doc.saved.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')});
  activate(entries.get('main.lex') || entries.values().next().value,true);
}
function markSaved(doc,name,source,handle,nativeId) {
  if(!doc) return;
  if(entries.get(doc.name)!==doc)return;
  if(name===doc.name)Object.assign(doc,{saved:source,handle,nativeId});
  else {
    if(entries.has(name)){showError(new Error('Saved a copy. Reopen it to refresh the workspace.'));return;}
    const copy={name,saved:source,draft:doc.draft,handle,nativeId};
    entries.set(name,copy);
    if(active===doc){doc.draft=doc.saved;active=copy;tabs.add(copy);}
  }
  $('filename').textContent=active.name;modified();list();status('Saved '+name);
}
const options={types:[{description:'Lexora program',accept:{'text/plain':['.lex']}}]};
async function openLocal(file,handle=null) {
  if(!file.name.toLowerCase().endsWith('.lex') || file.size>1048576) throw new Error('Choose a .lex file up to 1 MB.');
  openDocument(file.name,await file.text(),handle);
}
async function openFile() {
  if(host)return send('open');
  if(!window.showOpenFilePicker)return $('openFile').click();
  try{const [handle]=await showOpenFilePicker(options);await openLocal(await handle.getFile(),handle);}catch(e){showError(e);}
}
$('openFile').onchange=async e=>{try{if(e.target.files[0])await openLocal(e.target.files[0]);}catch(error){showError(error);}finally{e.target.value='';}};
$('openFolder').onchange=async e=>{
  try{
    const files=Array.from(e.target.files).filter(f=>/\.lex$/i.test(f.name));
    if(files.length>200||files.reduce((n,f)=>n+f.size,0)>5242880) throw new Error('Open a folder with up to 200 Lexora files and 5 MB of source.');
    openProject(await Promise.all(files.map(async f=>({name:f.webkitRelativePath.split('/').slice(1).join('/'),saved:await f.text()}))));
  }catch(error){showError(error);}finally{e.target.value='';}
};
async function save(as=false) {
  const doc=active,source=editor.value,suggestedName=doc.name.split('/').pop();
  if(host){
    const ticket=String(++saveSerial);pendingSaves.set(ticket,doc);
    return send('save',{name:suggestedName,source,id:as?null:doc.nativeId,ticket});
  }
  try{
    if(doc.connected&&!as){
      await projectRequest('save',doc.name,source);
      markSaved(doc,doc.name,source,null,null);return;
    }
    if(!window.showSaveFilePicker){
      const a=document.createElement('a');
      const filename=as?prompt('Save a copy as',suggestedName):suggestedName;
      if(!filename)return;
      a.download=/\.lex$/i.test(filename)?filename:filename+'.lex';
      a.href=URL.createObjectURL(new Blob([source],{type:'text/plain'}));a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      status('Requested download of '+a.download);return;
    }
    const handle=(!as && doc.handle) || await showSaveFilePicker({...options,suggestedName});
    if(!/\.lex$/i.test(handle.name))throw new Error('Use a filename ending in .lex.');
    const stream=await handle.createWritable();
    await stream.write(source);await stream.close();
    markSaved(doc,handle.name,source,handle,null);
  }catch(e){showError(e);}
}
function theme(dark) {
  document.documentElement.classList.toggle('dark',dark);
  $('theme').replaceChildren(icon(dark?'sun':'moon'),dark?'Light theme':'Dark theme');
}
theme(matchMedia('(prefers-color-scheme: dark)').matches);
$('theme').onclick=()=>theme(!document.documentElement.classList.contains('dark'));
$('new').onclick=()=>{
  if(dirty()&&!confirm('Keep your draft in a tab and start a new file?'))return;
  let name;
  do{name='Untitled'+(++sequence===1?'':' '+sequence)+'.lex';}while(entries.has(name));
  openDocument(name,'');
};
$('open').onclick=openFile;
$('save').onclick=()=>save();
$('saveas').onclick=()=>save(true);
$('folder').onclick=()=>connected?reloadProject():host?send('folder'):$('openFolder').click();
$('run').onclick=()=>execute('run');$('check').onclick=()=>execute('check');$('stop').onclick=stop;
$('clear').onclick=clear;
$('copy').onclick=async()=>{
  try{
    if(host)send('copy',{text:$('output').textContent});
    else await navigator.clipboard.writeText($('output').textContent);
    status('Output copied');
  }catch{status('Select the output and press '+mod+'C to copy.');}
};
$('help').onclick=()=>$('shortcuts').showModal();
const actions={'n':'new','o':'open','s':'save','enter':'run','k':'check','/':'help'};
for(const [key,id] of Object.entries(actions)){
  const dt=document.createElement('dt'),dd=document.createElement('dd'),kbd=document.createElement('kbd');
  dt.textContent=id[0].toUpperCase()+id.slice(1);kbd.textContent=mod+(key==='enter'?'Enter':key.toUpperCase());
  dd.append(kbd);$('keys').append(dt,dd);
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && worker)stop();
  if(!e.metaKey && !e.ctrlKey)return;
  const action=e.shiftKey && e.key.toLowerCase()==='s'?'saveas':actions[e.key.toLowerCase()];
  if(action && !$('shortcuts').open) {e.preventDefault();$(action).click();}
});
if(!host) window.addEventListener('beforeunload',e=>{if(hasChanges()){e.preventDefault();e.returnValue='';}});
$('split').onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);};
$('split').onpointermove=e=>{
  if(e.target.hasPointerCapture(e.pointerId)){
    const rect=$('workspace').getBoundingClientRect();
    document.documentElement.style.setProperty('--console',Math.max(95,Math.min(rect.height-180,rect.bottom-e.clientY))+'px');
  }
};
const names=['Plain English','Mixed syntax','Lists and loops','Grade calculator','Functions','Dictionaries','Ranges and match','Callbacks','English functions'];
Object.keys(bundle.samples).forEach((key,i)=>button($('samples'),names[i],()=>openDocument(key+'.lex',bundle.samples[key]),'book'));
window.studio={
  opened:(name,text,id)=>openDocument(name,text,null,id),
  project:docs=>openProject(docs),
  saved:(name,source,id,ticket)=>{
    const doc=ticket?pendingSaves.get(ticket):active;
    pendingSaves.delete(ticket);
    if(doc)markSaved(doc,doc.nativeId===id ? doc.name : name,source,null,id);
  },
  cancelled:ticket=>pendingSaves.delete(ticket),
  error:text=>showError(new Error(text)),
  command:id=>$(id)?.click()
};
openDocument('Welcome.lex',[
  '# Welcome to Lexora','name is Aman','Say "Hello, ${name}!"','',
  'fruits is a list of apples and oranges','For each fruit in fruits','    Say fruit','End','',
  '# Try changing the number below','Repeat 2 times','    Say I can write Lexora','End',''
].join('\n'));
execute('run');
send('ready');
if(connected)reloadProject();
