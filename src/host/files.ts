import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { register, text, csv, parseCsv } from '../standard-library/data.js';
import type { OperationRegistry } from '../runtime/registry.js';

export interface Policy {
  root?:string;
  read?:boolean;
  write?:boolean;
  overwrite?:boolean;
  delete?:boolean;
  environment?:string[];
  system?:boolean;
  commands?:Record<string,string[]>;
}

export function deny(message='Permission denied. Grant the capability in a trusted policy.'): never {throw Error(message);}
const maxBytes=4*1024*1024;
export class Workspace {
  readonly root:string;
  constructor(readonly policy:Policy) {
    this.root=policy.root ? fs.realpathSync(policy.root) : '';
    if(this.root && (!fs.statSync(this.root).isDirectory() || this.root===path.parse(this.root).root))
      deny('Choose a dedicated data folder.');
  }
  resolve(input:unknown,folder=false):string{
    if(!this.root)deny();
    const name=text(input);
    if(folder && name==='.')return this.root;
    const parts=name.split('/');
    if(parts.length>64 || parts.some(s=>!s || s==='.'||s==='..'|| /[\x00-\x1f\\:*?"<>|]|[. ]$/.test(s)
      || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)))deny('Unsafe path. Use a relative path inside the data folder.');
    let current=this.root;
    for(const [index,part] of parts.entries()){
      current=path.join(current,part);
      const stat=fs.lstatSync(current,{throwIfNoEntry:false});
      if(!stat)continue;
      if(stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink!==1 || index!==parts.length-1)))deny('Links and special files are forbidden.');
      const relative=path.relative(this.root,fs.realpathSync(current));
      if(relative.startsWith('..'+path.sep)||relative==='..'||path.isAbsolute(relative))deny();
    }
    return current;
  }
  read(input:unknown):string {
    if(this.policy.read!==true)deny();
    const file=this.resolve(input);
    const fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW??0) | (fs.constants.O_NONBLOCK??0));
    try{
      const s=fs.fstatSync(fd);
      if(!s.isFile()||s.nlink!==1||s.size>maxBytes)deny('Expected a regular file up to 4 MiB.');
      return fs.readFileSync(fd,'utf8');
    }finally{fs.closeSync(fd);}
  }
  write(input:unknown,data:string,append=false):void {
    if(this.policy.write!==true)deny();
    const file=this.resolve(input);
    const size=fs.lstatSync(file,{throwIfNoEntry:false})?.size;
    if(!append && size!==undefined && this.policy.overwrite!==true)deny('Overwrite permission required.');
    if(Buffer.byteLength(data)+(append?(size??0):0)>maxBytes)deny('File exceeds 4 MiB.');
    const f=fs.constants;
    const fd=fs.openSync(file,f.O_WRONLY|f.O_CREAT|(f.O_NOFOLLOW??0)|(f.O_NONBLOCK??0)|
      (size===undefined?f.O_EXCL:append?f.O_APPEND:0),0o600);
    try{
      const stat=fs.fstatSync(fd);
      if(!stat.isFile()||stat.nlink!==1)deny();
      if(!append)fs.ftruncateSync(fd);
      fs.writeFileSync(fd,data);
    }finally{fs.closeSync(fd);}
  }
}

export function registerFiles(reg:OperationRegistry,space:Workspace,args:readonly string[]):void{
  const p=space.policy;
  const add=register.bind(null,reg);
  const read=(name:unknown,folder=false)=>p.read===true?space.resolve(name,folder):deny();
  add('read file',['path'],v=>space.read(v));
  add('write file',['path','content'],(v,s)=>space.write(v,text(s)));
  add('append file',['path','content'],(v,s)=>space.write(v,text(s),true));
  add('read json',['path'],v=>{try{return JSON.parse(space.read(v));}catch(e){if(e instanceof SyntaxError)throw Error('Invalid JSON file.');throw e;}});
  add('write json',['path','value'],(v,s)=>space.write(v,JSON.stringify(s)));
  add('read csv',['path'],v=>parseCsv(space.read(v)));
  add('write csv',['path','rows'],(v,s)=>space.write(v,csv(s!)));
  add('copy file',['source','target'],(a,b)=>{
    if(p.write!==true)deny();
    const src=read(a);
    if(fs.statSync(src).size>maxBytes)deny();
    fs.copyFileSync(src,space.resolve(b),fs.constants.COPYFILE_EXCL);
  });
  add('delete file',['path'],v=>{if(p.delete!==true)deny();fs.unlinkSync(space.resolve(v));});
  add('move file',['source','target'],(a,b)=>{
    if(p.write!==true||p.delete!==true)deny();
    const src=read(a),dest=space.resolve(b);
    if(!fs.statSync(src).isFile())deny();
    fs.linkSync(src,dest);
    try{fs.unlinkSync(src);}catch(e){fs.unlinkSync(dest);throw e;}
  });
  add('file exists',['path'],v=>fs.existsSync(read(v,true)));
  add('file info',['path'],v=>{const s=fs.statSync(read(v,true));return {size:s.size,modified:s.mtime.toISOString(),directory:s.isDirectory()};});
  add('create folder',['path'],v=>{if(p.write!==true)deny();fs.mkdirSync(space.resolve(v),{recursive:true,mode:0o700});});
  add('list folder',['path'],v=>fs.readdirSync(read(v,true)).sort());
  add('join path',['folder','name'],(a,b)=>path.posix.join(text(a),text(b)));
  add('file name',['path'],a=>path.posix.basename(text(a)));
  add('temporary file',[],()=>{const name='temp-'+randomUUID()+'.txt';space.write(name,'');return name;});
  add('arguments',[],()=>args);
  add('environment',['name'],v=>Array.isArray(p.environment)&&p.environment.includes(text(v))?process.env[text(v)]??null:deny());
  add('system info',[],()=>p.system===true?{platform:process.platform,architecture:process.arch}:deny());
  add('system command',['name'],v=>{
    const command=p.commands && Object.hasOwn(p.commands,text(v))?p.commands[text(v)]:undefined;
    if(!space.root||!Array.isArray(command)||!command.length||!command.every(x=>typeof x==='string')||!path.isAbsolute(command[0]!))deny();
    const result=spawnSync(command[0]!,command.slice(1),{shell:false,env:{},cwd:space.root,timeout:3000,killSignal:'SIGKILL',maxBuffer:65536,encoding:'utf8',windowsHide:true});
    if(result.error||result.status!==0)throw Error('Approved command failed or timed out.');
    return result.stdout;
  });
}

