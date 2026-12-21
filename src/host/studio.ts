import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {spawn,type ChildProcess} from 'node:child_process';
import {readFileSync,realpathSync,readdirSync,statSync} from 'node:fs';
import {join,dirname,resolve,relative,parse} from 'node:path';
import {Workspace} from './files.js';
import {loadPolicy} from './index.js';
import {text,record} from '../standard-library/data.js';

const maxSource=1048576;
function files(root:string){
  const docs:{name:string;saved:string;connected:boolean}[]=[];
  let total=0,items=0;
  function walk(folder:string,depth:number){
    if(depth>16)throw Error('Choose a smaller project folder.');
    for(const file of readdirSync(folder,{withFileTypes:true})){
      if(++items>5000)throw Error('Choose a smaller project folder.');
      if(file.name.startsWith('.')||file.name==='node_modules'||file.isSymbolicLink())continue;
      const full=join(folder,file.name);
      if(file.isDirectory())walk(full,depth+1);
      else if(file.isFile()&&/\.lex$/i.test(file.name)){
        const s=statSync(full);
        total+=s.size;
        if(s.nlink!==1||s.size>maxSource||total>5242880||docs.length>=200)throw Error('Choose up to 200 regular .lex files under 5 MiB total.');
        docs.push({name:relative(root,full).split('\\').join('/'),saved:readFileSync(full,'utf8'),connected:true});
      }
    }
  }
  walk(root,0);
  return docs;
}

// This endpoint serves one explicitly selected folder. No arbitrary commands, flags or paths.
export function studioServer(dir:string,bin:string,policy?:string,registry?:string){
  const root=realpathSync(dir);
  if(!statSync(root).isDirectory()||root===parse(root).root)throw Error('Choose a project directory.');
  if(policy)loadPolicy(policy);
  const workspace=new Workspace({root,read:true,write:true,overwrite:true});
  const secret=randomBytes(32).toString('hex');
  const page=readFileSync(join(dirname(bin),'Lexora.html'));
  let program:ChildProcess|undefined;
  let known=new Map<string,string>();
  const stop=()=>{if(program&&!program.killed)program.kill('SIGKILL');};
  function run(command:string,arg:string){
    if(program)throw Error('Stop the current program first.');
    const argv=[bin,command];
    if(['run','check','serve','trace'].includes(command)){
      if(!known.has(arg))throw Error('Choose a saved project file.');
      const target=workspace.resolve(arg);
      if(workspace.read(arg)!==known.get(arg))throw Error('File changed on disk. Reload your project.');
      if(command==='trace'){argv[1]='run';argv.push('--trace','--profile');}
      argv.push(target);
      if(policy)argv.push('--permissions='+policy);
      if(command==='serve')argv.push('--port=0');
    }else if(['list','install','uninstall','update','search','init'].includes(command)){
      if(arg && (!/^[a-z][a-z0-9-]{0,62}(@[~^]?[0-9]+\.[0-9]+\.[0-9]+)?$/.test(arg)))throw Error('Use a package name or a versioned package specifier.');
      if(arg)argv.push(arg);
      if(registry)argv.push('--registry='+registry);
    }else throw Error('Unsupported Studio command.');
    return new Promise<string>((done,reject)=>{
      const child=spawn(process.execPath,argv,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
      program=child;
      let output='',answered=false;
      const timer=setTimeout(stop,30000);
      const capture=(chunk:Buffer)=>{
        if(answered)return;
        output+=chunk.toString('utf8');
        if(output.length>262144){output=output.slice(0,262144)+'\nOutput limit reached.';stop();}
        if(command==='serve'&&output.includes('Listening at http://127.0.0.1:')){
          answered=true;clearTimeout(timer);done(output);
        }
      };
      child.stdout.on('data',capture);
      child.stderr.on('data',capture);
      child.on('error',reject);
      child.on('close',code=>{
        clearTimeout(timer);
        if(program===child)program=undefined;
        if(code===0)done(output);else reject(Error(output||'Program stopped.'));
      });
    });
  }
  const server=createServer({requestTimeout:10000,headersTimeout:7000},async(req,res)=>{
    const address=server.address();
    const host=address && typeof address!=='string'?'127.0.0.1:'+address.port:'';
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
    if(req.headers.host!==host){res.writeHead(403);res.end();return;}
    if(req.method==='GET' && req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page);return;
    }
    if(req.method!=='POST'||req.url!=='/project'||req.headers.origin!=='http://'+host||
      req.headers['x-lexora-project']!==secret || req.headers['content-type']!=='application/json'){
      res.writeHead(403);res.end();return;
    }
    res.setHeader('Content-Type','application/json');
    try{
      let input='';
      req.setEncoding('utf8');
      for await(const chunk of req){input+=chunk;if(input.length>2*maxSource)throw Error('Request too large.');}
      const data=record(JSON.parse(input)),action=text(data.action);
      const arg=text(data.arg??'');
      if(action==='load'){
        const docs=files(root);
        known=new Map(docs.map(d=>[d.name,d.saved]));
        res.end(JSON.stringify({docs}));return;
      }
      if(action==='save'){
        const source=text(data.source);
        if(!known.has(arg)||arg.startsWith('lexora_modules/')||Buffer.byteLength(source)>maxSource)throw Error('Save a regular file in the project.');
        if(workspace.read(arg)!==known.get(arg))throw Error('The file has changed on disk. Save a separate copy.');
        workspace.write(arg,source);
        known.set(arg,source);
        res.end('{}');return;
      }
      if(action==='stop'){stop();res.end('{}');return;}
      res.end(JSON.stringify({output:await run(action,arg)}));
    }catch(error){
      res.writeHead(400);res.end(JSON.stringify({error:error instanceof Error?error.message:'Request failed.'}));
    }
  });
  server.maxConnections=12;
  server.on('close',stop);
  return {server,secret,stop};
}

export function startStudio(args:string[]){
  const dir=args[0];
  if(!dir||dir.startsWith('-')||args.slice(1).some(a=>!/^--(permissions|registry)=.+/.test(a)))
    throw Error('Use lexora studio <project-folder> [--permissions=policy.json] [--registry=folder].');
  const policy=args.find(s=>s.startsWith('--permissions='))?.slice(14);
  const reg=args.find(s=>s.startsWith('--registry='))?.slice(11);
  const studio=studioServer(dir,realpathSync(process.argv[1]!),policy?resolve(policy):undefined,reg&&!/^https?:/.test(reg)?resolve(reg):reg);
  const shutdown=()=>{studio.stop();studio.server.closeAllConnections();studio.server.close();};
  process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
  studio.server.listen(0,'127.0.0.1',()=>{
    const address=studio.server.address();
    if(address&&typeof address!=='string')console.log('Open this private Studio link on this computer. Keep it private and press Ctrl+C to stop.\nhttp://127.0.0.1:'+address.port+'/#'+studio.secret);
  });
}

