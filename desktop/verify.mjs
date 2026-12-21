import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { runText, LEXORA_VERSION } from '../dist/index.js';

const root = fileURLToPath(new URL('../examples/', import.meta.url));
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('build/engine.js', import.meta.url), 'utf8'), ctx);
const { execute, version } = ctx.LexoraEngine;
assert.equal(version, LEXORA_VERSION);
const paths = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.lex'));
for (const f of paths) {
  const entry = path.join(root, f);
  const source = fs.readFileSync(entry, 'utf8');
  const name = path.basename(entry);
  const get = relative => fs.readFileSync(path.join(path.dirname(entry), relative), 'utf8');
  for (const mode of ['check','run']) {
    const r = execute({source, name, mode}, get);
    assert.equal(r.code,0,f + ' ' + r.error);
    if (mode === 'run') assert.deepEqual([...r.lines], runText(source,entry).output, f);
  }
}
assert.equal(execute({source:'Say (missing)'}).line,1);
assert.equal(execute({source:'Say 3 / 0'}).code,1);
assert.equal(execute({source:'If true'}).code,2);
assert.equal(execute({source:'Import bad from "../outside.lex"'}).code,3);
assert.equal(execute({source:'Repeat 10001 times\nEnd'}).code,1);
assert.equal(execute({source:'name = Aman;\nSay name'}).lines[0],'Aman');
console.log('Desktop engine matches CLI for ' + paths.length + ' examples. Diagnostics and limits passed.');
