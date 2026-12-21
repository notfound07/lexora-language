import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import type {OperationRegistry} from '../runtime/registry.js';
import {LexoraRuntimeError} from '../core/errors.js';
import {TYPE_NOTHING} from '../semantic/scopes.js';
import {NOTHING_VALUE} from '../runtime/values.js';
import {native,record,register,runtime,text,type Data} from '../standard-library/data.js';
import {deny,type Workspace} from './files.js';

export interface WebPolicy { listen?:boolean; cors?:string[]; requestsPerMinute?:number; logging?:boolean }
type Handler = (data:Data)=>Data;
interface Route {method:string;pattern:string;handle:Handler}
const verbs=['GET','POST','PUT','PATCH','DELETE'];
const types:Record<string,string>={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.txt':'text/plain'};
function match(pattern:string,pathname:string){
  const parts=pattern.split('/'),segments=pathname.split('/');
  if(parts.length!==segments.length)return;
  const params:Record<string,string>=Object.create(null);
  for(const [i,item] of parts.entries()){
    if(item.startsWith(':'))params[item.slice(1)]=decodeURIComponent(segments[i]!);
    else if(item!==segments[i])return;
  }
  return params;
}
class BadRequest extends Error {}
async function readBody(req:IncomingMessage):Promise<Data>{
  const chunks:Buffer[]=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>262144)throw new BadRequest();
    chunks.push(chunk);
  }
  if(!size)return null;
  const raw=Buffer.concat(chunks).toString('utf8');
  if(req.headers['content-type']?.split(';')[0]?.trim()==='application/json'){
    try{return JSON.parse(raw);}catch{throw new BadRequest();}
  }
  return raw;
}

export class WebApplication {
  private readonly routes:Route[]=[];
  private readonly middleware:Handler[]=[];
  private readonly required=new Map<string,string[]>();
  private readonly sessions=new Map<string,{data:Data;expiry:number}>();
  private staticFolder?:string;
  private window=0;
  private count=0;
  private sealed=false;
  constructor(private space:Workspace,private policy:WebPolicy,reg:OperationRegistry){
    for(const route of [true,false]){
      const name=route?'route':'middleware';
      reg.register({name,params:route?['method','path','handler']:['handler'],description:name,returnType:TYPE_NOTHING,
        execute:(args,span,invoke)=>{
          const fn=args.at(-1);
          const invalid=(msg:string):never=>{throw new LexoraRuntimeError('LEX-RUN-008',msg,span);};
          if(this.sealed||!invoke||fn?.kind!=='function')return invalid('Register a function before serving requests.');
          const handle:Handler=data=>native(invoke(fn,[runtime(data)]));
          if(route){
            const method=text(native(args[0]!)).toUpperCase(), pattern=text(native(args[1]!));
            if(!verbs.includes(method)||!pattern.startsWith('/')||this.routes.some(r=>r.method===method&&r.pattern===pattern))
              return invalid('Invalid or duplicate route.');
            this.routes.push({method,pattern,handle});
          }else this.middleware.push(handle);
          return NOTHING_VALUE;
        }});
    }
    register(reg,'require fields',['path','fields'],(p,f)=>{
      if(this.sealed||!Array.isArray(f))deny('Register a list of required fields before starting.');
      this.required.set(text(p),f.map(text));
    });
    register(reg,'serve static',['folder'],dir=>{
      if(this.sealed||space.policy.read!==true)deny();
      space.resolve(dir,true);this.staticFolder=text(dir);
    });
  }
  server(log:(s:string)=>void=()=>{}){
    if(this.policy.listen!==true)deny('Serving requires the listen permission.');
    if(this.sealed)deny('Already serving.');
    this.sealed=true;
    const server=createServer({requestTimeout:10000,headersTimeout:8000},(req,res)=>{
      if(this.policy.logging===true)res.once('finish',()=>log((req.method??'')+' '+(res.getHeader('X-Lexora-Route')??'-')+' '+res.statusCode));
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Cache-Control','no-store');
      this.dispatch(req,res).catch(err=>{
        if(!res.headersSent){res.removeHeader('Set-Cookie');res.writeHead(err instanceof BadRequest||err instanceof URIError?400:500);}
        res.end(res.statusCode===400?'Invalid request':'Request failed');
      });
    });
    server.maxConnections=128;
    server.setTimeout(15000,socket=>socket.destroy());
    return server;
  }
  private async dispatch(req:IncomingMessage,res:ServerResponse){
    const send=(status:number,body:string,type='text/plain')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});res.end(body);
    };
    const now=Date.now();
    if(now-this.window>=60000){this.window=now;this.count=0;}
    if(++this.count>(this.policy.requestsPerMinute??120))return send(429,'Too many requests');
    const host=req.headers.host??'';
    if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))return send(403,'Invalid host');
    const origin=req.headers.origin;
    if(origin && origin!=='http://'+host){
      if(!Array.isArray(this.policy.cors)||!this.policy.cors.includes(origin))return send(403,'Origin denied');
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Methods',verbs.join(', '));
      res.setHeader('Access-Control-Allow-Headers','content-type, authorization');
    }
    if(req.method==='OPTIONS')return send(204,'');
    const url=new URL(req.url??'/','http://127.0.0.1');
    const cookies:Record<string,string>=Object.create(null);
    for(const pair of (req.headers.cookie??'').split(';')){
      const i=pair.indexOf('=');
      if(i>0)cookies[pair.slice(0,i).trim()]=decodeURIComponent(pair.slice(i+1));
    }
    const old=cookies.lexora??'';
    delete cookies.lexora;
    const session=this.sessions.get(old);
    const valid=session && session.expiry>now;
    const body=await readBody(req);
    const request={method:req.method??'',path:url.pathname,headers:Object.fromEntries(Object.entries(req.headers)
      .filter(([k,v])=>k!=='cookie'&&typeof v==='string').map(([k,v])=>[k,String(v)])),query:Object.fromEntries(url.searchParams),cookies,session:valid?session.data:{},body};
    const respond=(value:Data)=>{
      if(typeof value!=='object'||value===null||Array.isArray(value))return send(200,JSON.stringify(value),'application/json');
      const result=record(value);
      const status=Number(result.status??200);
      if(!Number.isInteger(status)||status<200||status>599)throw Error();
      const set:string[]=[];
      if(result.session!==undefined){
        if(JSON.stringify(result.session).length>8192)throw Error();
        if(this.sessions.size>=1000)this.sessions.delete(this.sessions.keys().next().value!);
        const key=valid?old:randomUUID();
        this.sessions.set(key,{data:result.session,expiry:now+1800000});
        set.push('lexora='+key+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800');
      }
      for(const [name,v] of Object.entries(record(result.cookies??{}))){
        if(!/^[a-zA-Z0-9_-]+$/.test(name)||name==='lexora')throw Error();
        set.push(name+'='+encodeURIComponent(text(v))+'; HttpOnly; SameSite=Strict; Path=/');
      }
      if(set.length)res.setHeader('Set-Cookie',set);
      if(result.html!==undefined)return send(status,text(result.html),'text/html');
      if(result.text!==undefined)return send(status,text(result.text));
      return send(status,JSON.stringify(Object.hasOwn(result,'json')?result.json:result),'application/json');
    };
    for(const fn of this.middleware){
      const response=fn({...request,params:{}});
      if(response!==null)return respond(response);
    }
    for(const route of this.routes){
      if(route.method!==req.method)continue;
      const params=match(route.pattern,url.pathname);
      if(!params)continue;
      if(/^[a-z0-9_:/.-]+$/i.test(route.pattern))res.setHeader('X-Lexora-Route',route.pattern);
      const fields=this.required.get(route.pattern);
      if(fields&&['POST','PATCH','PUT'].includes(route.method)&&fields.some(k=>!body||typeof body!=='object'||!Object.hasOwn(body,k)))
        return send(400,'Missing required field');
      return respond(route.handle({...request,params}));
    }
    if(req.method==='GET'&&this.staticFolder){
      const name=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
      const type=types[path.extname(name)];
      if(type&&!name.split('/').some(p=>p.startsWith('.'))){
        try{return send(200,this.space.read(this.staticFolder==='.'?name:this.staticFolder+'/'+name),type);}
        catch{return send(404,'Not found');}
      }
    }
    return send(404,'Not found');
  }
}

