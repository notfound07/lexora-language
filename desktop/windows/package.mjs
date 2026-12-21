import '../host.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import path from 'node:path';
import { runText, LEXORA_VERSION } from '../../dist/index.js';

const src = fileURLToPath(new URL('.', import.meta.url));
const out = path.resolve(src,'../build');
const work = mkdtempSync(path.join(out,'windows-'));
const stage = path.join(work,'Lexora Studio Preview');
const name = 'Lexora-Studio-Windows.zip';
const archive = path.join(work,name);
const release = path.resolve(src,'../../releases/v'+LEXORA_VERSION+'-preview');
mkdirSync(stage);

try {
  for (const file of ['Studio.ico','Lexora.html']) copyFileSync(path.join(out,file),path.join(stage,file));
  for (const file of ['Install Lexora.cmd','Uninstall Lexora.cmd','cli.cmd','lexora.cmd','README.txt']) {
    const text=readFileSync(path.join(src,file),'utf8').replace('@VERSION@',LEXORA_VERSION).replace(/\r?\n/g,'\r\n');
    if (file.endsWith('.cmd')) {
      assert.match(text,/^[\x00-\x7f]*$/);
      for (const line of text.replace(/\^\r\n/g,'').split('\r\n')) assert.ok(line.length < 7000, 'Command too long');
    }
    writeFileSync(path.join(stage,file),text);
  }
  const cli=path.join(stage,'lexora.cjs');
  for(const file of ['lexora.cjs','http-worker.cjs'])copyFileSync(path.join(out,'host',file),path.join(stage,file));
  const run=(...args)=>execFileSync(process.execPath,[cli,...args],{encoding:'utf8'}).replaceAll('\r\n','\n');
  assert.equal(run('version').trim(),'lexora '+LEXORA_VERSION);
  const programs = readdirSync('examples',{recursive:true}).filter(file=>file.endsWith('.lex'));
  for (const file of programs) {
    const entry=path.resolve('examples',file);
    run('check',entry);
    const expected=runText(readFileSync(entry,'utf8'),entry).output;
    assert.equal(run('run',entry),expected.map(line=>line+'\n').join(''),file);
  }
  console.log('Windows CLI bundle verified on '+process.platform+' across '+programs.length+' examples.');
  if(process.platform==='win32'){
    execFileSync('powershell.exe',['-NoProfile','-Command',
      "$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath 'Lexora Studio Preview' -DestinationPath '" + name + "'"],{cwd:work});
  }else{
    execFileSync('zip',['-q','-X','-r',archive,path.basename(stage)],{cwd:work});
    execFileSync('unzip',['-tq',archive]);
  }
  renameSync(archive,path.join(release,name));
  console.log('Windows preview kit built at '+path.join(release,name));
} finally {
  rmSync(work,{recursive:true,force:true});
}

