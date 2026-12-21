import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { icons } from './icons.mjs';

const base = fileURLToPath(new URL('.', import.meta.url));
const read = p => readFileSync(path.join(base, p), 'utf8');
const version = JSON.parse(read('../package.json')).version;
const out = path.join(base, 'build');
mkdirSync(out, { recursive: true });
const result = await build({
  entryPoints: [path.join(base, 'engine.mjs')], bundle: true, platform: 'browser',
  format: 'iife', globalName: 'LexoraEngine', target: 'es2022', minify: true, write: false,
  plugins: [{ name: 'native-file-access', setup(b) {
    // These imports belong to the Node-only loader. Desktop always passes its own resolver.
    b.onResolve({ filter: /^node:(fs|path)$/ }, args => ({ path: args.path, namespace: 'host' }));
    b.onLoad({filter: /.*/, namespace: 'host'}, () => ({contents: 'module.exports = {};'}));
  }}]
});
const engine = result.outputFiles[0].text;
writeFileSync(path.join(out, 'engine.js'), engine);
const worker = engine + '\nself.onmessage = e => self.postMessage(LexoraEngine.execute(e.data));';
const examples = ['plain-english','mixed-syntax','lists-and-loops','grade-calculator','functions-and-recursion','dictionaries','ranges','callbacks','english-functions'];
const samples = Object.fromEntries(examples.map(key => [key, read('../examples/' + key + '.lex')]));
const data = JSON.stringify({ worker, samples, version }).replaceAll('<','\\u003c');
const shared = await build({
  stdin:{contents:"export {formatSource} from '../src/tooling/format.ts'; export {completions} from '../src/tooling/completions.ts';",resolveDir:base},
  bundle:true,platform:'browser',format:'iife',globalName:'LexoraTools',minify:true,write:false
});
const html = read('editor.html')
  .replace('/*THEME*/', () => read('editor.css')+'\n'+read('workbench.css'))
  .replace('/*DATA*/', () => 'const bundle = ' + data + ';')
  .replace('/*APP*/', () => shared.outputFiles[0].text+'\n'+read('editor.js')+'\n'+read('workbench.js'));
writeFileSync(path.join(out, 'Lexora.html'), html);
icons(out);
const preview = path.join(base, '../releases/v'+version+'-preview');
mkdirSync(path.join(base,'../dist/cli'),{recursive:true});
writeFileSync(path.join(base,'../dist/cli/Lexora.html'),html);
mkdirSync(preview, { recursive: true });
writeFileSync(path.join(preview, 'Lexora.html'), html);
console.log('Built offline editor for Lexora ' + version);
