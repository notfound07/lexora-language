import {expect,it} from 'vitest';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runText,createHost} from '../../src/index.js';

it('denies database and network access by default',()=>{
  const host=createHost();
  try{
    expect(()=>runText('Run open database with ":memory:"','test.lex',host)).toThrow(/Permission/);
    expect(()=>runText('Say run http get with "https://example.com"','test.lex',host)).toThrow(/Origin denied/);
  }finally{host.close();}
});
it('binds untrusted values and supports transactions and persistent CRUD',()=>{
  const root=mkdtempSync(join(tmpdir(),'db-'));
  const host=createHost({root,database:true});
  const run=(source:string)=>runText(source,'test.lex',host).output;
  try{
    expect(run(readFileSync('projects/database/main.lex','utf8'))).toEqual(['[{"id":1,"title":"Learn Lexora"}]']);
    const injection="x'); DELETE FROM tasks; --";
    const create='Run open database with "local.sqlite"\nRun execute sql with "CREATE TABLE tasks (title TEXT)", []';
    run(create+'\nRun execute sql with "INSERT INTO tasks VALUES (?)", ["'+injection+'"]\nRun close database');
    run('Run open database with "local.sqlite"\nRun begin transaction\nRun execute sql with "DELETE FROM tasks", []\nRun rollback transaction');
    const query='rows is run query database with "SELECT title FROM tasks", []\nSay run json text with rows';
    expect(JSON.parse(run(query)[0])).toEqual([{title:injection}]);
    run('Run execute sql with "UPDATE tasks SET title = ?", ["new"]');
    expect(JSON.parse(run(query)[0])).toEqual([{title:'new'}]);
    for(const bad of ['ATTACH DATABASE ? AS external','PRAGMA writable_schema=ON','DELETE FROM tasks; DROP TABLE tasks'])
      expect(()=>run('Run execute sql with "'+bad+'", []')).toThrow();
    expect(()=>run('Run query database with "SELECT load_extension(?)", ["bad"]')).toThrow();
    run('Run execute sql with "DELETE FROM tasks", []');
    expect(run(query)).toEqual(['[]']);
  }finally{host.close();rmSync(root,{recursive:true,force:true});}
});
it('uses real loopback HTTP verbs, JSON, concurrent handles, timeouts, retries, headers and redirect refusal',async()=>{
  const root=mkdtempSync(join(tmpdir(),'http-'));
  let attempts=0;
  const server=createServer((req,res)=>{
    if(req.url==='/slow'){setTimeout(()=>res.end('late'),200);return;}
    if(req.url==='/redirect'){res.writeHead(302,{location:'/ok'});res.end();return;}
    if(req.url?.startsWith('/retry') && attempts++===0){res.writeHead(503);res.end();return;}
    let body='';req.on('data',d=>body+=d);
    req.on('end',()=>res.end([req.method,req.url,req.headers['x-test'],req.headers.authorization==='Bearer fake',body].join('|')));
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port;
  const file=join(root,'test.lex'),policy=join(root,'permissions.json');
  writeFileSync(policy,JSON.stringify({origins:[url],bearer:{[url]:'LEXORA_TEST_TOKEN'}}));
  async function run(source:string){
    writeFileSync(file,source);
    return promisify(execFile)(process.execPath,['dist/cli/bin.js','run',file,'--permissions='+policy],{env:{...process.env,LEXORA_TEST_TOKEN:'fake'},timeout:9000});
  }
  try{
    const code=['id is run start request with {url: "'+url+'/retry", headers: {"x-test":"yes"}, query: {q: "hi"}, retries: 1}',
      ...['get','post','put','patch','delete'].flatMap(m=>['response is run http '+m+' with "'+url+'/ok"'+(['get','delete'].includes(m)?'':', {n:1}'),"Say response's body"]),
      'reply is run await request with id',"Say reply's body"].join('\n');
    const {stdout}=await run(code);
    expect(stdout.trim().split('\n')).toEqual(['GET|/ok||true|','POST|/ok||true|{"n":1}','PUT|/ok||true|{"n":1}','PATCH|/ok||true|{"n":1}','DELETE|/ok||true|','GET|/retry?q=hi|yes|true|']);
    expect(attempts).toBe(2);
    for(const target of ['slow','redirect'])await expect(run('Say run http request with {url: "'+url+'/'+target+'", timeout: 45}')).rejects.toThrow(/timed out|redirect/);
  }finally{server.closeAllConnections();server.close();rmSync(root,{recursive:true,force:true});}
},15000);

