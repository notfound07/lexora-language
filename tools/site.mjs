import {readFileSync,writeFileSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {LEXORA_VERSION as version, packages,runText} from '../dist/index.js';
import {assets} from './assets.mjs';

const read=file=>readFileSync(file,'utf8');
const root=resolve('releases/v'+version+'-preview/site');
const registry=root+'/registry';
mkdirSync(root,{recursive:true});
rmSync(registry,{recursive:true,force:true});
for(const folder of ['mathkit'])packages(['publish','--registry='+registry],resolve('projects/packages',folder));
const lessons=JSON.parse(read('site/lessons.json'));
for(const [title,,,code,expected] of lessons)assert.equal(runText(code).output.join('\n'),expected,title);
const data={
  workerSource:read('desktop/build/engine.js')+'\nself.onmessage=e=>self.postMessage(LexoraEngine.execute(e.data));',
  lessons, packages:JSON.parse(read(registry+'/index.json')),assets:assets(version),
  release:'https://github.com/notfound07/lexora-language/releases/download/v'+version+'-preview/'
};
const init=Object.entries(data).map(([k,v])=>'const '+k+'='+JSON.stringify(v).replaceAll('<','\\u003c')+';').join('\n');
const html=read('site/index.html').replaceAll('@VERSION@',version)
  .replace('/*CSS*/',()=>read('site/style.css')).replace('/*DATA*/',()=>init).replace('/*APP*/',()=>read('site/app.js'));
writeFileSync(root+'/index.html',html);
copyFileSync('desktop/build/Lexora.html',root+'/Lexora.html');
const digest=createHash('sha256').update(html).update(read(root+'/Lexora.html')).digest('hex');
writeFileSync(root+'/sw.js',read('site/sw.js').replace('@DIGEST@',digest));
writeFileSync(root+'/.nojekyll','');
console.log('Verified '+lessons.length+' lessons and built '+root);
