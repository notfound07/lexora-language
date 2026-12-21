import * as fs from 'node:fs';
import * as path from 'node:path';
import { LexoraIOError } from '../core/errors.js';
import { createStandardRegistry } from '../standard-library/stdlib.js';
import { Workspace, registerFiles, type Policy } from './files.js';

import { databaseOps, type DatabaseAdapter } from './database.js';
import { httpOps, type NetworkPolicy } from './network.js';
import { WebApplication, type WebPolicy } from './web.js';
export interface HostPolicy extends Policy,NetworkPolicy,WebPolicy { database?:boolean; }
export function createHost(policy:HostPolicy={}, args:readonly string[]=[],adapter?:DatabaseAdapter){
  validatePolicy(policy);
  const registry=createStandardRegistry();
  const space=new Workspace(policy);
  registerFiles(registry,space,args);
  const cleanup=[databaseOps(registry,space,policy.database===true,adapter), httpOps(registry,policy)];
  const app=new WebApplication(space,policy,registry);
  return {registry,app,close(){for(const fn of cleanup.reverse())fn();}};
}
export function loadPolicy(file?:string):HostPolicy {
  if(!file) return {};
  try{
    const config=JSON.parse(fs.readFileSync(file,'utf8'));
    if(!config || typeof config!=='object'||Array.isArray(config))throw Error();
    validatePolicy(config);
    if(config.root)config.root=path.resolve(path.dirname(file),config.root);
    return config;
  }catch{throw new LexoraIOError('LEX-IO-004','Cannot load the requested JSON permission policy.');}
}


function validatePolicy(policy: HostPolicy): void {
  const invalid = () => { throw new LexoraIOError('LEX-IO-004','Invalid permission policy field type.'); };
  const strings = (v: unknown) => Array.isArray(v) && v.every(item => typeof item === 'string');
  for (const key of ['read','write','overwrite','delete','system','database','logging','listen'] as const) {
    if (policy[key] !== undefined && typeof policy[key] !== 'boolean') invalid();
  }
  for (const list of [policy.cors,policy.origins,policy.environment]) {
    if (list !== undefined && !strings(list)) invalid();
  }
  if (policy.root !== undefined && typeof policy.root !== 'string') invalid();
  if (policy.requestsPerMinute !== undefined &&
      (!Number.isSafeInteger(policy.requestsPerMinute) || policy.requestsPerMinute < 1)) invalid();
  for (const field of ['bearer','commands'] as const) {
    const value = policy[field];
    if (value === undefined) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
    for (const item of Object.values(value)) {
      if (field === 'commands' ? !strings(item) : typeof item !== 'string') invalid();
    }
  }
}
