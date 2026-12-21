const el=id=>document.getElementById(id);

let page=0, job, timer;
const drafts=lessons.map(row=>row[3]);
function stop(){
  clearTimeout(timer);
  job?.terminate();
  job=null;
  el('run').textContent='▶ Run';
}
function result(text,bad=false){
  stop();
  el('output').textContent=text;
  el('output').className=bad?'bad':'';
  el('state').textContent=bad?'Error':'Finished';
}
function run(){
  if(job){result('Stopped by user.');return;}
  const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));
  try{
    const current=job=new Worker(url);
    el('state').textContent='Running';
    el('run').textContent='■ Stop';
    current.onmessage=({data})=>{
      if(current===job)result(data.error||data.lines.join('\n')||'No output',!!data.error);
    };
    current.onerror=()=>{if(current===job)result('Could not start the interpreter.',true);};
    timer=setTimeout(()=>result('Time limit reached. Try a smaller loop.',true),4000);
    current.postMessage({source:el('source').value,name:'main.lex'});
  }catch(e){result(e.message,true);}
  finally{URL.revokeObjectURL(url);}
}
function select(index){
  stop();
  page=index;
  [...el('choices').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===page)));
  const [title,description,exercise]=lessons[page];
  el('topic').textContent=title;
  el('explain').textContent=description;
  el('challenge').textContent=exercise;
  el('source').value=drafts[page];
  el('output').textContent='Select Run to see your output.';
  el('output').className='';
  el('state').textContent='Ready';
}
lessons.forEach(([title],index)=>{
  const b=document.createElement('button');
  b.textContent='0'+(index+1)+'   '+title;
  b.onclick=()=>select(index);
  el('choices').append(b);
});
el('source').oninput=()=>{drafts[page]=el('source').value;};
el('source').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();run();}};
el('run').onclick=run;
el('reset').onclick=()=>{drafts[page]=lessons[page][3];select(page);};
el('save').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([el('source').value],{type:'text/plain'}));
  a.download='main.lex';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
function catalog(){
  el('catalog').replaceChildren();
  const base=location.protocol==='https:'?new URL('registry/',location.href).href:'https://notfound07.github.io/lexora-language/registry/';
  for(const pkg of packages.filter(p=>p.name.includes(el('search').value.trim().toLowerCase()))){
    const card=document.createElement('article'),code=document.createElement('pre');
    card.textContent=pkg.name+' · '+pkg.version;
    code.textContent='lexora init demo\nlexora install '+pkg.name+'@'+pkg.version+' --registry='+base;
    card.append(code);el('catalog').append(card);
  }
  if(!el('catalog').children.length)el('catalog').textContent='No matching packages.';
}
el('search').oninput=catalog;
catalog();
const local=location.protocol==='file:';
if(local)el('download-note').textContent='Private local builds for testing only. The Mac package uses a local runtime and the Windows ZIP contains setup scripts. Native Windows installers require the release workflow.';
const downloads=local ? [['Windows setup kit','Lexora-Studio-Windows.zip'],...assets.slice(2)] : assets;
for(const [title,file] of downloads){
  const a=document.createElement('a'),sub=document.createElement('span');
  a.href=file==='Lexora.html'?'./Lexora.html':local?'../'+file:release+file;
  if(local||file==='Lexora.html')a.download=file;
  a.textContent=title+' ↓';sub.textContent=file;
  a.append(sub);el('assets').append(a);
}
select(0);
if(location.protocol==='https:' && 'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
}
