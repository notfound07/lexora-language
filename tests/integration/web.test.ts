import {it,expect} from 'vitest';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHost,runText,type HostPolicy} from '../../src/index.js';
import {spawn} from 'node:child_process';

async function serve(code:string,test:(request:(path:string,method?:string,data?:unknown,headers?:Record<string,string>)=>Promise<Response>)=>Promise<void>,policy:HostPolicy={}){
  const root=mkdtempSync(join(tmpdir(),'web-'));
  cpSync('projects/web/public',join(root,'public'),{recursive:true});
  const host=createHost({root,read:true,database:true,listen:true,...policy});
  try{
    runText(code,'app.lex',host);
    const server=host.app.server();
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    try{
      await test((path,method='GET',data,headers)=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)}));
    }finally{server.closeAllConnections();server.close();await once(server,'close');}
  }finally{host.close();rmSync(root,{recursive:true,force:true});}
}
const app=(name:string)=>readFileSync('projects/web/'+name+'.lex','utf8');
it('serves plain text, route parameters, HTML and static files',async()=>{
  await serve(app('hello'),async req=>expect(await (await req('/')).text()).toBe('Hello Lexora!'));
  await serve(app('rest'),async req=>expect(await (await req('/hello/Aman?q=nice')).json()).toEqual({name:'Aman',query:{q:'nice'}}));
  await serve(app('static'),async req=>{
    expect(await (await req('/')).text()).toContain('Hello from Lexora');
    expect((await req('/%2e%2e%2fsecret.txt')).status).toBe(404);
  });
});
it('serves and validates both todo backends',async()=>{
  for(const name of ['todos','database'])await serve(app(name),async req=>{
    expect((await req('/tasks','POST',{})).status).toBe(400);
    expect((await req('/tasks','POST',{title:'Build'})).status).toBe(201);
    expect(await (await req('/tasks')).json()).toEqual(name==='todos'?['Build']:[{title:'Build'}]);
  });
});
it('handles all CRUD verbs',async()=>{
  await serve(app('crud'),async req=>{
    for(const method of ['POST','PUT','PATCH']){
      expect((await req('/entry',method,{method})).status).toBe(200);
      expect(await (await req('/entry')).json()).toEqual({method});
    }
    expect((await req('/entry','DELETE')).status).toBe(204);
    expect(await (await req('/entry')).json()).toBe(null);
  });
});
it('checks middleware, origin, sessions, cookies, safe errors and rate limit',async()=>{
  await serve([
    'Define function guard with request','If request\'s path is "/blocked"','Return {status: 403, text: "Blocked"}','End','End',
    'Define function start with request','Return {session: {city: "Pune"}, cookies: {theme: "light"}, html: "<b>Hi</b>"}','End',
    'Define function next with request',"Return {json: [request's session's city,request's cookies's theme]}",'End',
    'Run middleware with function named guard','Run route with GET, "/", function named start','Run route with GET, "/next", function named next'
  ].join('\n'),async req=>{
    expect((await req('/blocked')).status).toBe(403);
    expect((await req('/','GET',undefined,{origin:'https://untrusted.test'})).status).toBe(403);
    const r=await req('/','GET',undefined,{origin:'https://allowed.test'});
    expect(r.headers.get('access-control-allow-origin')).toBe('https://allowed.test');
    expect(await r.text()).toBe('<b>Hi</b>');
    const cookie=r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
    expect(await (await req('/next','GET',undefined,{cookie})).json()).toEqual(['Pune','light']);
    expect((await req('/next')).status).toBe(500);
    expect((await req('/')).status).toBe(429);
  },{cors:['https://allowed.test'],requestsPerMinute:5});
});
it('starts and shuts down the real CLI server',async()=>{
  const child=spawn(process.execPath,['dist/cli/bin.js','serve','projects/web/hello.lex','--port=0','--permissions=projects/web/access.json']);
  try{
    const [data]=await Promise.race([once(child.stdout,'data'),once(child,'exit')]);
    expect(await (await fetch(String(data).trim().split(' ').at(-1)!)).text()).toBe('Hello Lexora!');
  }finally{if(child.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}}
});
