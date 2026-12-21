import { LexoraRuntimeError } from '../core/errors.js';
import { TYPE_UNKNOWN } from '../semantic/scopes.js';
import type { OperationRegistry } from '../runtime/registry.js';
import { NOTHING_VALUE, makeBoolean, makeString, makeInteger, makeDecimal, type RuntimeValue } from '../runtime/values.js';

export type Data = null | boolean | number | string | Data[] | { [key: string]: Data };
export function native(value:RuntimeValue,depth=0):Data {
  if(depth>64) throw Error('Data exceeds 64 levels.');
  switch(value.kind){
    case 'function': throw Error('Cannot serialize a function.');
    case 'nothing': return null;
    case 'dictionary': return Object.fromEntries([...value.entries].map(([k,v])=>[k,native(v,depth+1)]));
    case 'list': return value.elements.map(v=>native(v,depth+1));
    default:return value.value;
  }
}
export function runtime(data:unknown,depth=0):RuntimeValue {
  if(depth>64) throw Error('Data exceeds 64 levels.');
  if(data===null || data===undefined)return NOTHING_VALUE;
  if(typeof data==='string')return makeString(data);
  if(typeof data==='boolean')return makeBoolean(data);
  if(typeof data==='number' && Number.isFinite(data))return Number.isInteger(data)?makeInteger(data):makeDecimal(data);
  if(Array.isArray(data))return {kind:'list',elements:data.map(x=>runtime(x,depth+1))};
  if(typeof data==='object')return {kind:'dictionary',entries:new Map(Object.entries(data).map(([k,v])=>[k,runtime(v,depth+1)]))};
  throw Error('Unsupported data value.');
}
export function text(v:unknown):string {
  if(typeof v!=='string')throw Error('Expected text.');
  return v;
}
export function record(v:unknown):Record<string,Data>{
  if(!v || typeof v!=='object'||Array.isArray(v))throw Error('Expected a dictionary.');
  return v as Record<string,Data>;
}
export function register(reg:OperationRegistry,name:string,params:string[],fn:(...args:Data[])=>unknown):void {
  reg.register({name,params,returnType:TYPE_UNKNOWN,description:name,execute(args,span){
    try{return runtime(fn(...args.map(arg=>native(arg))));}
    catch(error){throw new LexoraRuntimeError('LEX-RUN-008',name+' — '+(error instanceof Error?error.message:'Operation failed.'),span);}
  }});
}
export function parseCsv(source:string):string[][] {
  if (!source) return [];
  const rows:string[][]=[];
  let row:string[]=[], field='', quoted=false, closed=false;
  for(let i=0;i<source.length;i++){
    const c=source[i]!;
    if(quoted){
      if(c!=='"')field+=c;
      else if(source[i+1]==='"'){field+='"';i++;}
      else {quoted=false;closed=true;}
    }else if(c===',' || c==='\n' || c==='\r'){
      row.push(field);field='';closed=false;
      if(c!==','){rows.push(row);row=[];if(c==='\r' && source[i+1]==='\n')i++;}
    }else if(closed)throw Error('Unexpected text after quoted CSV field.');
    else if(c==='"'){if(field)throw Error('Unexpected quote in CSV field.');quoted=true;}
    else field+=c;
  }
  if(quoted)throw Error('Unclosed CSV field.');
  if(row.length || closed || field)rows.push([...row,field]);
  return rows;
}
export function csv(data:Data):string{
  if(!Array.isArray(data))throw Error('CSV expects a list of rows.');
  return data.map(row=>{
    if(!Array.isArray(row))throw Error('Each CSV row must be a list.');
    return row.map(v=>{
      if(v!==null && typeof v==='object')throw Error('Use flat CSV cells.');
      return '"'+String(v??'').replaceAll('"','""')+'"';
    }).join(',');
  }).join('\r\n');
}
export function registerData(reg:OperationRegistry):void {
  register(reg,'parse json',['source'],s=>{try{return JSON.parse(text(s));}catch{throw Error('Invalid JSON.');}});
  register(reg,'json text',['value'],v=>JSON.stringify(v));
  register(reg,'parse csv',['source'],s=>parseCsv(text(s)));
  register(reg,'csv text',['rows'],csv);
  register(reg,'current time',[],()=>new Date().toISOString());
  register(reg,'date parts',['date'],v=>{
    const d=new Date(text(v));
    return {iso:d.toISOString(),year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),milliseconds:d.getTime()};
  });
  register(reg,'lookup',['object','key'],(data,k)=>{const obj=record(data);return Object.hasOwn(obj,text(k))?obj[text(k)]:null;});
}

