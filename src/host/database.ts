import { type DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { OperationRegistry } from '../runtime/registry.js';
import { register, text, type Data } from '../standard-library/data.js';
import { deny, type Workspace } from './files.js';

export interface Connection {
  query(sql:string,params:SQLInputValue[]):unknown;
  execute(sql:string,params:SQLInputValue[]):unknown;
  transaction(action:'begin'|'commit'|'rollback'):void;
  close():void;
}
export interface DatabaseAdapter { open(path:string):Connection }
type Authorizer = {setAuthorizer(fn:(action:number,arg1:string|null,arg2:string|null)=>number):void};
export const sqlite:DatabaseAdapter={open(filename){
  const library=process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')|undefined;
  if(!library)throw Error('Use Node 24.18 or later with SQLite.');
  const db=new library.DatabaseSync(filename,{allowExtension:false,enableDoubleQuotedStringLiterals:false}) as DatabaseSync & Authorizer;
  if(typeof db.setAuthorizer!=='function'){db.close();throw Error('SQLite authorization requires Node 24.18 or later.');}
  const c=library.constants as unknown as Record<string,number>;
  const actions=new Set(['CREATE_TABLE','CREATE_INDEX','SELECT','READ','INSERT','UPDATE','DELETE','TRANSACTION'].map(x=>c['SQLITE_'+x]));
  const functions=new Set('count sum avg max min total length lower upper coalesce ifnull abs round date datetime strftime like substr'.split(' '));
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY; PRAGMA busy_timeout=1500; PRAGMA max_page_count=16384;');
  db.setAuthorizer((action,_,name)=>actions.has(action) ||
    (action===c.SQLITE_FUNCTION && functions.has((name??'').toLowerCase())) ? c.SQLITE_OK! : c.SQLITE_DENY!);
  function statement(sql:string,read=false){
    const source=sql.trim().replace(/;$/,'');
    if(source.length>16000 || /[;\0]/.test(source) ||
      !(read?/^select\b/i:/^(create (table|index)|insert|update|delete)\b/i).test(source))throw Error('Expected one permitted SQL statement.');
    return db.prepare(source);
  }
  return {
    query(sql,params){
      const rows=[];
      for(const row of statement(sql,true).iterate(...params)){
        if(rows.length>=10000)throw Error('Limit the query to 10000 rows.');
        rows.push(row);
      }
      return rows;
    },
    execute(sql,params){
      const result=statement(sql).run(...params);
      return {changes:Number(result.changes),id:Number(result.lastInsertRowid)};
    },
    transaction(action){db.exec(action);},close(){db.close();}
  };
}};
export function databaseOps(reg:OperationRegistry,space:Workspace,allowed:boolean,adapter=sqlite){
  let db:Connection|undefined;
  const current=()=>db??deny('Open a database first.');
  const close=()=>{db?.close();db=undefined;};
  const add=register.bind(null,reg);
  add('open database',['file'],v=>{
    if(!allowed)deny();
    const filename=text(v);
    let target=':memory:';
    if(filename!==target){
      if(!/^[a-z0-9_-]+\.sqlite$/i.test(filename))deny('Use a simple .sqlite filename.');
      for(const suffix of ['-journal','-wal','-shm'])space.resolve(filename+suffix);
      target=space.resolve(filename);
    }
    close();db=adapter.open(target);
  });
  const params=(data:Data|undefined)=>{
    if(!Array.isArray(data))throw Error('Pass SQL parameters as a list.');
    return data.map(v=>{
      if(v===null||typeof v==='number'||typeof v==='string')return v;
      if(typeof v==='boolean')return Number(v);
      throw Error('Use scalar SQL parameters.');
    });
  };
  add('query database',['sql','parameters'],(sql,values)=>current().query(text(sql),params(values)));
  add('execute sql',['sql','parameters'],(sql,values)=>current().execute(text(sql),params(values)));
  for(const op of ['begin','commit','rollback'] as const) add(op+' transaction',[],()=>current().transaction(op));
  add('close database',[],close);
  return close;
}

