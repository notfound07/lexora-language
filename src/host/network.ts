import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { type Data, register, text, record } from '../standard-library/data.js';
import type { OperationRegistry } from '../runtime/registry.js';
import { deny } from './files.js';

export interface NetworkPolicy {
  origins?:string[];
  bearer?:Record<string,string>;
}
function bounded(value:unknown,min:number,max:number):number{
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)throw Error('Invalid HTTP timeout or retry count.');
  return value;
}
export function httpOps(reg:OperationRegistry,policy:NetworkPolicy){
  const jobs=new Map<number,{worker:Worker;memory:SharedArrayBuffer;deadline:number}>();
  let serial=0;
  function start(input:Data|undefined):number{
    const opts=record(input);
    const url=new URL(text(opts.url));
    if(!Array.isArray(policy.origins)||!policy.origins.includes(url.origin)||url.username||url.password ||
       !(url.protocol==='https:' || (url.protocol==='http:' && ['127.0.0.1','[::1]'].includes(url.hostname))))deny('Origin denied. Only approved HTTPS origins or local loopback are supported.');
    if(jobs.size>=8)deny('Finish a request before starting another.');
    for(const [name,value] of Object.entries(record(opts.query??{})))url.searchParams.set(name,String(value));
    const method=text(opts.method??'GET').toUpperCase();
    if(!['GET','POST','PUT','PATCH','DELETE'].includes(method))throw Error('Unsupported HTTP method.');
    const headers:Record<string,string>=Object.create(null);
    for(const [name,value] of Object.entries(record(opts.headers??{}))){
      if(!/^[a-z0-9-]+$/i.test(name)||/^(host|content-length|transfer-encoding|connection|upgrade|proxy-.*)$/i.test(name)||/[\r\n]/.test(text(value)))deny('Invalid header.');
      headers[name.toLowerCase()]=text(value);
    }
    const token=policy.bearer && Object.hasOwn(policy.bearer,url.origin) ? policy.bearer[url.origin]:undefined;
    if(token){
      const secret=process.env[token];
      if(!secret)deny('Missing approved credential.');
      headers.authorization='Bearer '+secret;
    }
    const body=opts.body===undefined?undefined:typeof opts.body==='string'?opts.body:JSON.stringify(opts.body);
    if(body!==undefined && typeof opts.body!=='string')headers['content-type']??='application/json';
    if((method==='GET'&&body!==undefined)||Buffer.byteLength(body??'')>1048576)throw Error('Invalid or oversized HTTP body.');
    const timeout=bounded(opts.timeout??5000,10,30000),retries=bounded(opts.retries??0,0,3);
    const memory=new SharedArrayBuffer(2*1024*1024+4);
    const base=typeof __filename==='string'&&!import.meta.url ? pathToFileURL(__filename).href : import.meta.url;
    const target=new URL(base.endsWith('.ts')?'./http-worker.ts':base.endsWith('.cjs')?'./http-worker.cjs':'./http-worker.js',base);
    const worker=new Worker(target,{execArgv:[],env:{},workerData:{memory,url:url.href,method,headers,body,timeout,retries}});
    worker.on('error',()=>{const flag=new Int32Array(memory,0,1);Atomics.store(flag,0,-1);Atomics.notify(flag,0);});
    jobs.set(++serial,{worker,memory,deadline:Date.now()+(retries+1)*timeout+2000});
    return serial;
  }
  function finish(id:unknown){
    const job=typeof id==='number'?jobs.get(id):undefined;
    if(!job)throw Error('Unknown HTTP request.');
    jobs.delete(Number(id));
    const flag=new Int32Array(job.memory,0,1);
    Atomics.wait(flag,0,0,Math.max(0,job.deadline-Date.now()));
    void job.worker.terminate();
    const size=Atomics.load(flag,0);
    if(size<1)throw Error('Request timed out or response too large.');
    const result=JSON.parse(Buffer.from(job.memory,4,size).toString());
    if(result.error)throw Error(result.error);
    return result;
  }
  const add=register.bind(null,reg);
  add('start request',['options'],start);
  add('await request',['id'],finish);
  add('http request',['options'],o=>finish(start(o)));
  for(const method of ['get','post','put','patch','delete']){
    const takesBody=!['get','delete'].includes(method);
    add('http '+method,takesBody?['url','body']:['url'],(url,body)=>finish(start({method,url:text(url),...(takesBody?{body:body??null}:{})})));
  }
  return Object.assign(()=>{for(const {worker} of jobs.values())void worker.terminate();jobs.clear();},
    {get:(url:string)=>finish(start({url}))});
}

