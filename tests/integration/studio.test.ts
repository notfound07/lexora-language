import {it,expect} from 'vitest';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,cpSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {studioServer} from '../../src/host/studio.js';
import {packages} from '../../src/index.js';

it('serves the local workspace only with a valid session and origin, checks stale saves, runs programs and manages packages',async()=>{
  const root=mkdtempSync(join(tmpdir(),'lexora-studio-'));
  const registry=join(root,'registry');
  const program=join(root,'main.lex');
  const policy=join(root,'access.json');
  cpSync('projects/packages/demo',root,{recursive:true});
  packages(['publish','--registry='+registry],resolve('projects/packages/mathkit'));
  writeFileSync(policy,'{"database":true}');
  const {server,secret,stop}=studioServer(root,resolve('dist/cli/bin.js'),policy,registry);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  function send(action:string,arg='',source='',token=secret,site=origin){
    return fetch(origin+'/project',{method:'POST',headers:{'X-Lexora-Project':token,Origin:site,'Content-Type':'application/json'},body:JSON.stringify({action,arg,source})});
  }
  try{
    const html=await (await fetch(origin)).text();
    expect(html).toContain('Lexora Studio');
    expect(html).not.toContain(secret);
    expect((await send('load','','','no')).status).toBe(403);
    expect((await send('load','','',secret,'https://other.test')).status).toBe(403);
    expect((await send('save','main.lex','Say unsafe')).status).toBe(400);
    const result=await (await send('load')).json();
    expect(result.docs.map(d=>d.name)).toEqual(['main.lex']);
    expect((await send('save','../escape.lex','Say hi')).status).toBe(400);
    expect((await send('run','--permissions=other')).status).toBe(400);
    expect((await send('install','../out')).status).toBe(400);
    expect((await send('shell','anything')).status).toBe(400);
    expect((await (await send('install')).json()).output).toContain('mathkit@1.0.0');
    expect((await (await send('list')).json()).output).toContain('mathkit@1.0.0');
    expect((await (await send('run','main.lex')).json()).output.trim()).toBe('42');
    expect((await send('save','main.lex',readFileSync('projects/database/main.lex','utf8'))).ok).toBe(true);
    expect((await (await send('run','main.lex')).json()).output).toContain('Learn Lexora');
    writeFileSync(program,'Say outside');
    expect((await send('save','main.lex','Say changed')).status).toBe(400);
    expect(readFileSync(program,'utf8')).toBe('Say outside');
    expect((await send('stop')).ok).toBe(true);
  }finally{
    stop();server.closeAllConnections();server.close();await once(server,'close');rmSync(root,{recursive:true,force:true});
  }
},15000);
