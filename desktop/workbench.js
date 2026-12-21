// Editor tools. All source rendering uses textContent or escaped syntax tokens.
function selectLine(number){
  const lines=editor.value.split('\n');
  if(number<1||number>lines.length)return;
  const start=lines.slice(0,number-1).reduce((n,s)=>n+s.length+1,0);
  editor.focus();editor.setSelectionRange(start,start+lines[number-1].length);
  editor.scrollTop=Math.max(0,(number-4)*26);position();
}
function review(delta){
  if(!events.length)return;
  step=Math.max(0,Math.min(events.length-1,step+delta));
  const event=events[step];
  if(event.file===active.name)selectLine(event.line);
  status('Trace '+(step+1)+' / '+events.length+' · '+event.file+' line '+event.line+' · '+event.kind+' · depth '+event.depth);
}
$('debug').onclick=()=>execute('trace');
$('prevStep').onclick=()=>review(-1);
$('nextStep').onclick=()=>review(1);
function updateText(code,start=0){
  editor.value=code;editor.setSelectionRange(start,start);
  editor.oninput ? editor.oninput() : editor.dispatchEvent(new Event('input'));
  editor.focus();
}
function indent(source){
  let level=0;
  return source.split('\n').map(raw=>{
    const s=raw.trim();
    if(!s)return '';
    if(/^(?:otherwise|else|when|end)\b/i.test(s))level=Math.max(0,level-1);
    const line=' '.repeat(prefs.spaces*level)+s;
    if(/^(?:if|else|otherwise|when|match|for|repeat|until|while|(?:define|create) (?:a )?function)\b/i.test(s))level++;
    return line;
  }).join('\n');
}
$('format').onclick=()=>{
  const code=indent(editor.value);
  if(code!==editor.value)updateText(code,Math.min(editor.selectionStart,code.length));
  status('Formatted indentation');
};
$('find').onclick=()=>{$('searchbar').hidden=false;$('search').focus();};
$('hideSearch').onclick=()=>{$('searchbar').hidden=true;editor.focus();};
$('next').onclick=()=>{
  const query=$('search').value;
  if(!query)return;
  let i=editor.value.indexOf(query,editor.selectionEnd);
  if(i<0)i=editor.value.indexOf(query);
  if(i<0)return status('No matches');
  selectLine(editor.value.slice(0,i).split('\n').length);
  editor.setSelectionRange(i,i+query.length);position();
};
$('search').onkeydown=e=>{if(e.key==='Enter')$('next').click();};
$('replace').onclick=()=>{
  const query=$('search').value;
  if(!query)return;
  const parts=editor.value.split(query);
  if(parts.length>1)updateText(parts.join($('replacement').value));
  status('Replaced '+(parts.length-1)+' matches');
};
const phrases=['Say ','Remember ','Constant ','If ','Otherwise','End','For each ','For number from 1 to 10','Repeat 3 times','Match ','When ',
  'While ','Until ','Continue','Break','Define function ','Return ','function taking x returning ','function named ','Run ','Import ',
  'run map items with ','run read file with ','run http request with ','run query database with ','run parse json with ','run json text with '];
$('complete').onclick=()=>{
  const panel=$('suggestions'),end=editor.selectionStart;
  const word=editor.value.slice(0,end).match(/[a-z_0-9]+$/i)?.[0]||'';
  const names=Array.from(editor.value.matchAll(/^\s*(?:remember |constant |define function )?([a-z_]\w*)\s+(?:is |as |with |[=])/gim),m=>m[1]);
  const options=[...new Set([...names,...phrases])].filter(s=>s.toLowerCase().startsWith(word.toLowerCase())).slice(0,9);
  panel.replaceChildren();
  for(const item of options)button(panel,item,()=>{
    const value=editor.value.slice(0,end-word.length)+item+editor.value.slice(end);
    updateText(value,end-word.length+item.length);panel.hidden=true;
  },'code');
  panel.hidden=!options.length;
  if(!options.length)status('No matching suggestions');
};
$('settings').onclick=()=>$('preferences').showModal();
function applySettings(){
  document.documentElement.style?.setProperty('--font',prefs.font+'px');
  for(const k of ['font','spaces','duration'])$(k).value=String(prefs[k]);
  $('autosave').checked=prefs.autosave;
}
try{
  const saved=JSON.parse(window.localStorage.getItem('lexora.settings')||'{}');
  for(const [k,values] of Object.entries({font:[13,15,17,19],spaces:[2,4],duration:[5,10,20]})){
    if(values.includes(saved[k]))prefs[k]=saved[k];
  }
  prefs.autosave=saved.autosave===true;
}catch{}
applySettings();
for(const key of Object.keys(prefs))$(key).onchange=()=>{
  prefs[key]=key==='autosave'?$(key).checked:Number($(key).value);
  if(!prefs.autosave)clearTimeout(autoTimer);
  applySettings();
  try{window.localStorage.setItem('lexora.settings',JSON.stringify(prefs));}catch{}
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    $('hideSearch').click();$('suggestions').hidden=true;
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();$('find').click();}
  if(e.ctrlKey&&e.code==='Space'){e.preventDefault();$('complete').click();}
});
async function reloadProject(){
  if(!permit())return;
  try{
    const {docs}=await projectRequest('load');
    if(!docs.length)return status('Empty project. Use init in Terminal to create main.lex.');
    openProject(docs,true);
    status('Connected to local project · '+docs.length+' files');
  }catch(e){showError(e);}
}
async function projectCommand(cmd,arg){
  if(projectBusy||serving)return status('Stop the active program first.');
  const running=['run','check','serve','trace'].includes(cmd);
  if(running&&unsaved(entries.get(arg)))return status('Save your changes before running a project file.');
  if(!running && !['list','search'].includes(cmd) && !confirm('Run lexora '+cmd+' '+arg+' in this project?'))return;
  if(worker)stop();
  clear();projectBusy=true;
  $('run').hidden=true;$('stop').hidden=false;$('check').disabled=true;
  status('Running lexora '+cmd);
  try{
    const result=await projectRequest(cmd,arg);
    serving=cmd==='serve';$('output').textContent=result.output||'Done';
    finish(serving?'Serving':'Finished','good');
    status(['install','uninstall','init','update'].includes(cmd)?'Reload the project folder to see changes.':'Ready');
  }catch(e){
    finish('Error','bad');showError(e);
    const part=e.message.split('\n')[0].match(/:(\d+):\d+$/);
    if(part){diagnostic=Number(part[1]);position();$('goto').hidden=false;$('goto').textContent='Go to line '+diagnostic;$('goto').onclick=()=>selectLine(diagnostic);}
  }finally{projectBusy=false;}
}
function terminal(on){
  $('commandbar').hidden=!on;
  if(on)$('command').focus();
}
$('terminal').onclick=()=>terminal($('commandbar').hidden);
$('packages').onclick=()=>{terminal(true);command('list');};
function command(raw){
  const line=raw.trim().replace(/^lexora\s+/,'');
  const cmd=line.split(/\s+/)[0].toLowerCase(),arg=line.slice(cmd.length).trim();
  if(cmd==='clear')return clear();
  if(cmd==='stop')return stop();
  if(cmd==='help'||!cmd){
    $('output').textContent='run · check · trace · stop · version · list · clear\nProject mode also supports reload, serve, init, install, update, search and uninstall.\nStart it from a system terminal with lexora studio <project-folder>.';
    return;
  }
  if(cmd==='version'){$('output').textContent='lexora '+bundle.version;return;}
  if(connected && cmd==='reload')return reloadProject();
  if(connected && (['list','search','init','install','update','uninstall','serve'].includes(cmd) ||
    (['run','check','trace'].includes(cmd)&&(arg||active.connected)))){
    return projectCommand(cmd,arg||(['run','check','trace','serve'].includes(cmd)?active.name:''));
  }
  if(cmd==='list'){
    const packages=new Set([...entries.keys()].filter(s=>s.startsWith('lexora_modules/')).map(s=>s.split('/')[1]));
    $('output').textContent=([...packages].join('\n')||'No packages in this workspace.')+'\nManage dependencies with lexora studio <project-folder> from your system terminal.';
    return;
  }
  if(['run','check','trace'].includes(cmd)&&(!arg||arg===active.name))return execute(cmd);
  status('Type help for available commands.');
}
$('commandbar').onsubmit=e=>{e.preventDefault();command($('command').value);$('command').value='';};

