export interface Manifest {name:string;version:string;dependencies:Record<string,string>;files:string[]}
export interface Archive {manifest:Manifest;sources:Record<string,string>}
export interface Entry {name:string;version:string;integrity:string}

export function packageName(value:string):string {
  if(typeof value!=='string'||!/^[a-z][a-z0-9-]{0,62}$/.test(value)||/^(con|aux|prn|nul|com\d|lpt\d)$/.test(value)) throw Error('Invalid package name.');
  return value;
}
export function version(v:string):number[] {
  if(typeof v!=='string'||!/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(v))
    throw Error('Expected a stable major.minor.patch version.');
  return v.split('.').map(Number);
}
function compare(a:number[],b:number[]):number{
  return a[0]!-b[0]! || a[1]!-b[1]! || a[2]!-b[2]!;
}
export function satisfies(v:string,range:string):boolean{
  const a=version(v);
  if(range==='*'||range==='latest')return true;
  const op=/^(\^|~|>=|<=|>|<|=)/.exec(range)?.[0]??'';
  const b=version(range.slice(op.length)),diff=compare(a,b);
  switch(op){
    case '^':return diff>=0 && a[0]===b[0] && (b[0]!==0 || (a[1]===b[1] && (b[1]!==0 || diff===0)));
    case '~':return diff>=0 && a[0]===b[0] && a[1]===b[1];
    case '>=':return diff>=0;
    case '<=':return diff<=0;
    case '>':return diff>0;
    case '<':return diff<0;
    default:return diff===0;
  }
}
export function resolve(root:Manifest,candidates:(name:string)=>Entry[],load:(entry:Entry)=>Archive){
  type Need={name:string;range:string;ancestors:string[]};
  const needs=(pkg:Manifest,ancestors:string[]):Need[]=>Object.entries(pkg.dependencies).map(([name,range])=>({name,range,ancestors}));
  let reason='No matching package',budget=5000;
  function visit(queue:Need[],chosen:Map<string,Entry>):Map<string,Entry>|undefined{
    if(!queue.length)return chosen;
    if(--budget<0||queue.length>1024||chosen.size>128||queue[0]!.ancestors.length>64)throw Error('Dependency budget exceeded.');
    const [{name,range,ancestors},...remaining]=queue as [Need,...Need[]];
    if(ancestors.includes(name)){reason='Dependency cycle through '+name;return;}
    const previous=chosen.get(name);
    if(previous){
      if(satisfies(previous.version,range))return visit(remaining,chosen);
      reason='Version conflict for '+name;return;
    }
    const entries=candidates(name).filter(e=>satisfies(e.version,range)).sort((a,b)=>compare(version(b.version),version(a.version)));
    if(!entries.length)reason='No matching version for '+name+' '+range;
    for(const entry of entries){
      const pkg=load(entry).manifest;
      const result=visit([...needs(pkg,[...ancestors,name]),...remaining],new Map(chosen).set(name,entry));
      if(result)return result;
    }
    return;
  }
  const result=visit(needs(root,[root.name]),new Map());
  if(!result)throw Error(reason);
  return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name));
}

