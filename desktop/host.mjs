import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir=fileURLToPath(new URL('.',import.meta.url));
const out=path.join(dir,'build/host');
const options={platform:'node',target:'node24',format:'cjs',bundle:true,define:{'import.meta.url':'undefined'}};
mkdirSync(out,{recursive:true});
for(const [input,file] of [['cli/bin','lexora'],['host/http-worker','http-worker']]){
  await build({...options,entryPoints:[path.resolve(dir,'../src/'+input+'.ts')],outfile:path.join(out,file+'.cjs')});
}
copyFileSync(path.join(dir,'build/Lexora.html'),path.join(out,'Lexora.html'));

