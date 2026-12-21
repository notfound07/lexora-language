import * as fs from 'node:fs';
import * as path from 'node:path';
import {homedir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {OperationRegistry} from '../runtime/registry.js';
import {httpOps} from '../host/network.js';
import {record,text} from '../standard-library/data.js';
import {packageName,resolve,satisfies,version,type Manifest,type Archive,type Entry} from './resolve.js';

export const packageCommands=['init','install','uninstall','update','list','publish','search'];
function validFile(input:string){
  if(typeof input!=='string'||input.length>200||!/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.lex$/.test(input)
    ||input.split('/').some(s=>/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s)))throw Error('Unsafe source path in package.');
  return input;
}
function manifest(value:unknown):Manifest{
  const m=record(value);
  if(m.scripts!==undefined)throw Error('Package scripts are forbidden.');
  const name=packageName(text(m.name)),v=text(m.version);version(v);
  const dependencies=Object.fromEntries(Object.entries(record(m.dependencies??{})).map(([key,s])=>{
    satisfies('0.0.0',text(s));return [packageName(key),s as string];
  }));
  const files=m.files??['main.lex'];
  if(!Array.isArray(files)||!files.length||files.length>128||new Set(files.map(f=>text(f).toLowerCase())).size!==files.length)
    throw Error('Declare 1 to 128 unique Lexora files.');
  return {name,version:v,dependencies,files:files.map(f=>validFile(text(f)))};
}
function parseEntry(raw:unknown):Entry{
  const v=record(raw),name=packageName(text(v.name)),num=text(v.version),integrity=text(v.integrity);
  version(num);
  if(!/^[a-f0-9]{64}$/.test(integrity))throw Error('Invalid package integrity.');
  return {name,version:num,integrity};
}
function decodeList(data:string){
  const list=JSON.parse(data);
  if(!Array.isArray(list)||list.length>10000)throw Error('Invalid registry index or lockfile.');
  const entries=list.map(parseEntry);
  if(new Set(entries.map(e=>e.name+'@'+e.version)).size!==entries.length)throw Error('Duplicate package version in registry or lockfile.');
  return entries;
}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
function read(file:string):string{
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>1024*1024||stat.nlink!==1)throw Error('Expected a regular file under 1 MiB.');
  return fs.readFileSync(file,'utf8');
}
function ensure(dir:string){
  const stat=fs.lstatSync(dir,{throwIfNoEntry:false});
  if(!stat)fs.mkdirSync(dir,{recursive:true,mode:0o700});
  else if(!stat.isDirectory())throw Error('Expected a directory without links.');
  return dir;
}
function atomic(file:string,data:unknown){
  const tmp=file+'.'+randomUUID();
  fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  try{fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}
}
function archive(dir:string,m:Manifest):string{
  const sources:Record<string,string>=Object.create(null);
  for(const file of m.files){
    let current=dir;
    for(const part of file.split('/')){
      current=path.join(current,part);
      if(fs.lstatSync(current).isSymbolicLink())throw Error('Source links are forbidden.');
    }
    sources[file]=read(current);
  }
  const result=JSON.stringify({manifest:m,sources});
  if(Buffer.byteLength(result)>512*1024)throw Error('Package exceeds 512 KiB.');
  return result;
}
function unpack(data:string,entry:Entry):Archive{
  if(Buffer.byteLength(data)>512*1024)throw Error('Package exceeds 512 KiB.');
  if(digest(data)!==entry.integrity)throw Error('Integrity mismatch for '+entry.name);
  const raw=record(JSON.parse(data)),m=manifest(raw.manifest);
  if(m.name!==entry.name||m.version!==entry.version)throw Error('Registry metadata mismatch.');
  const files=record(raw.sources);
  const sources=Object.fromEntries(m.files.map(file=>[file,text(files[file])]));
  if(Object.keys(files).length!==m.files.length)throw Error('Unexpected source files.');
  return {manifest:m,sources};
}
const filename=(e:Entry)=>e.name+'-'+e.version+'.json';
function localList(file:string){return fs.existsSync(file)?decodeList(read(file)):[];}
function remoteGet(base:URL,name:string){
  const http=httpOps(new OperationRegistry(),{origins:[base.origin]});
  try{
    const result=http.get(new URL(name,base).href);
    if(!result.ok)throw Error('Registry returned HTTP '+result.status);
    return text(result.body);
  }finally{http();}
}
export function packages(args:readonly string[],dir=process.cwd()):string[]{
  const [command,...tail]=args;
  if(!command || !packageCommands.includes(command))throw Error('Unknown package command.');
  const source=tail.find(s=>s.startsWith('--registry='))?.slice(11)??path.join(homedir(),'.lexora','registry');
  const offline=tail.includes('--offline');
  const options=tail.filter(s=>!s.startsWith('--registry=')&&s!=='--offline');
  if(options.length>1)throw Error('Expected one package argument.');
  const target=options[0];
  if(target && (target.startsWith('-')||['list','publish'].includes(command)))throw Error('Unexpected package argument.');
  if(!source)throw Error('Supply a registry folder or URL.');
  const url=/^https?:\/\//.test(source)?new URL(source.replace(/\/?$/,'/')):undefined;
  if(url&&(url.username||url.password||url.search||url.hash))throw Error('Use a registry URL without credentials or query.');
  const registry=path.resolve(dir,source);
  const manifestFile=path.join(dir,'lexora.json'),lockFile=path.join(dir,'lexora.lock');
  if(command==='init'){
    const name=packageName(target??path.basename(dir).toLowerCase());
    const init={name,version:'0.1.0',files:['main.lex'],dependencies:{}};
    fs.writeFileSync(manifestFile,JSON.stringify(init,null,2)+'\n',{flag:'wx'});
    if(!fs.existsSync(path.join(dir,'main.lex')))fs.writeFileSync(path.join(dir,'main.lex'),'Say Hello Lexora\n',{flag:'wx'});
    return ['Initialized '+name];
  }
  const lock=localList(lockFile);
  if(command==='list')return lock.map(e=>e.name+'@'+e.version);
  const index=path.join(registry,'index.json');
  let entries:Entry[]|undefined;
  function catalog(){
    if(entries)return entries;
    if(offline)return lock;
    entries=url?decodeList(remoteGet(url,'index.json')):localList(index);
    return entries;
  }
  if(command==='search')return catalog().filter(e=>e.name.includes(target??'')).map(e=>e.name+'@'+e.version);
  const raw=JSON.parse(read(manifestFile));
  const m=manifest(raw);
  if(command==='publish'){
    if(url||offline)throw Error('Publish only to an explicit local registry directory.');
    const bytes=archive(dir,m);
    const entry={name:m.name,version:m.version,integrity:digest(bytes)};
    ensure(registry);
    const list=catalog();
    if(list.some(e=>filename(e)===filename(entry)))throw Error('Package version already published.');
    const dest=path.join(registry,filename(entry));
    fs.writeFileSync(dest,bytes,{flag:'wx'});
    try{atomic(index,[...list,entry]);}catch(error){fs.unlinkSync(dest);throw error;}
    return ['Published locally '+entry.name+'@'+entry.version];
  }
  const cache=ensure(path.join(ensure(path.join(dir,'.lexora')),'cache'));
  const cached=(e:Entry)=>path.join(cache,e.integrity+'.json');
  const local=new Map<string,Entry>();
  const refresh=new Set<string>();
  if(command==='uninstall'){
    if(!target||!Object.hasOwn(m.dependencies,packageName(target)))throw Error('Choose a direct dependency.');
    delete m.dependencies[target];
  }else if(command==='install'&&target){
    if(target.startsWith('.')||path.isAbsolute(target)){
      const pkg=path.resolve(dir,target);
      const spec=manifest(JSON.parse(read(path.join(pkg,'lexora.json'))));
      const bytes=archive(pkg,spec),entry={name:spec.name,version:spec.version,integrity:digest(bytes)};
      if(!fs.existsSync(cached(entry)))fs.writeFileSync(cached(entry),bytes,{flag:'wx',mode:0o600});
      local.set(spec.name,entry);m.dependencies[spec.name]=spec.version;
    }else{
      const [name,range,...extra]=target.split('@');
      if(extra.length)throw Error('Invalid package specifier.');
      const key=packageName(name!);
      m.dependencies[key]=range??'*';refresh.add(key);
    }
  }else if(command==='update'){
    if(target){
      const name=packageName(target);
      if(!lock.some(e=>e.name===name))throw Error('Cannot update an uninstalled package.');
      refresh.add(name);
    }else lock.forEach(e=>refresh.add(e.name));
  }
  const loaded=new Map<string,Archive>();
  function load(entry:Entry):Archive{
    const key=entry.integrity;
    const found=loaded.get(key);
    if(found){
      if(entry.name!==found.manifest.name||entry.version!==found.manifest.version)throw Error('Archive identity mismatch.');
      return found;
    }
    const file=cached(entry);
    const hit=fs.existsSync(file);
    if(!hit&&offline)throw Error('Offline cache miss for '+entry.name);
    const bytes=hit?read(file):url?remoteGet(url,filename(entry)):read(path.join(registry,filename(entry)));
    const decoded=unpack(bytes,entry);
    if(!hit)fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    loaded.set(key,decoded);return decoded;
  }
  const selected=resolve(m,name=>{
    if(local.has(name))return [local.get(name)!];
    const pinned=lock.find(e=>e.name===name);
    if(pinned&&!refresh.has(name))return [pinned];
    const matches=catalog().filter(e=>e.name===name);
    if(pinned && matches.some(e=>e.version===pinned.version && e.integrity!==pinned.integrity)){
      throw Error('Integrity changed for a locked version of '+name);
    }
    return matches;
  },load);
  const dest=path.join(dir,'lexora_modules');
  const prior=fs.lstatSync(dest,{throwIfNoEntry:false});
  if(prior){
    if(!prior.isDirectory())throw Error('Invalid modules directory.');
    const receipt=read(path.join(dest,'.managed'));
    if(receipt!==digest(JSON.stringify(lock)))throw Error('Modules do not match this lockfile.');
    // Never erase local edits or files that the previous installation did not own.
    const expected=new Map<string,string>([['.managed',receipt]]);
    for(const entry of lock)for(const [file,data] of Object.entries(load(entry).sources))expected.set(entry.name+'/'+file,data);
    const verify=(root:string,prefix='')=>{
      for(const item of fs.readdirSync(root,{withFileTypes:true})){
        const name=prefix+item.name,child=path.join(root,item.name);
        if(item.isDirectory()){
          if(![...expected.keys()].some(f=>f.startsWith(name+'/')))throw Error('Unmanaged package directory.');
          verify(child,name+'/');
        }else if(!item.isFile()||expected.get(name)!==read(child))throw Error('Preserve changed package file '+name+' before reinstalling.');
      }
    };
    verify(dest);
  }
  const stage=fs.mkdtempSync(path.join(dir,'.lexora-stage-')),backup=stage+'-old';
  try{
    for(const entry of selected)for(const [file,data] of Object.entries(load(entry).sources)){
      const out=path.join(stage,entry.name,file);
      fs.mkdirSync(path.dirname(out),{recursive:true});
      fs.writeFileSync(out,data,{flag:'wx'});
    }
    fs.writeFileSync(path.join(stage,'.managed'),digest(JSON.stringify(selected)));
    if(prior)fs.renameSync(dest,backup);
    try{
      fs.renameSync(stage,dest);
      atomic(lockFile,selected);
      atomic(manifestFile,{...raw,dependencies:m.dependencies});
    }catch(error){
      if(fs.existsSync(dest))fs.renameSync(dest,stage);
      if(prior)fs.renameSync(backup,dest);
      atomic(lockFile,lock);
      throw error;
    }
    if(prior)fs.rmSync(backup,{recursive:true});
  }finally{fs.rmSync(stage,{recursive:true,force:true});}
  return ['Resolved '+selected.length+' package(s).',...selected.map(e=>e.name+'@'+e.version)];
}

