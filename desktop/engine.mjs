// The browser and the macOS CLI use the same interpreter as the Node package.
// Only the host supplies files. No Node filesystem or network access is needed.
import { checkSource, runSource } from '../src/core/pipeline.ts';
import { createSourceFromText } from '../src/core/source.ts';
import { LexoraError, LexoraIOError } from '../src/core/errors.ts';
import { LEXORA_VERSION } from '../src/core/types.ts';

export const version = LEXORA_VERSION;
const outputLimit = 256 * 1024;

function resolvePath(from, relative, span) {
  const parts = from.split('/').slice(0, -1);
  if (!relative || relative.startsWith('/') || /[\\:\0]/.test(relative) || !/\.lex$/i.test(relative)) {
    throw new LexoraIOError('LEX-IO-005', 'Use a relative .lex path with forward slashes.', undefined, span);
  }
  for (const p of relative.split('/')) {
    if (p === '' || p === '.') continue;
    if (p !== '..') parts.push(p);
    else if (parts.length) parts.pop();
    else throw new LexoraIOError('LEX-IO-005', 'Import leaves the project folder.', undefined, span);
  }
  return parts.join('/');
}

export function execute({ source, name = 'Untitled.lex', mode = 'run', limits = {}, files = {} }, readModule) {
  const lines = [], trace = [];
  let profile;
  let size = 0;
  const resolver = {
    rootDir: '.',
    resolveEntry() { return { canonicalPath: name, displayPath: name }; },
    resolveImport(from, path, span) {
      const file = resolvePath(from, path, span);
      return { canonicalPath: file, displayPath: file };
    },
    readSource(file) {
      const text = readModule ? readModule(file) : Object.hasOwn(files, file) ? files[file] : null;
      if (typeof text !== 'string') {
        throw new LexoraIOError('LEX-IO-001', 'Cannot read ' + file + '. Open the project folder to include its .lex files.');
      }
      return createSourceFromText(text, file);
    }
  };
  try {
    const input = createSourceFromText(source, name);
    if (mode === 'check') {
      checkSource(input, { moduleResolver: resolver });
      lines.push('Syntax and semantic checks passed.');
    } else {
      const result=runSource(input, {
        captureOutput:false,
        trace: mode==='trace'?({kind,span,depth})=>{
          if(trace.length<2000)trace.push({kind,file:span.filePath,line:span.start.line,depth});
        }:undefined,
        moduleResolver: resolver,
        maxLoopIterations: limits.maxLoopIterations,
        maxRecursionDepth: limits.maxRecursionDepth,
        output(line) {
          size += line.length + 1;
          if (size > outputLimit) throw new Error('Output limit reached. Reduce the number of printed lines.');
          lines.push(line);
        }
      });
      profile=result.profile;
    }
    return { code: 0, lines, profile, trace };
  } catch (err) {
    const known = err instanceof LexoraError;
    const code = known ? ({IOError: 3, SyntaxError: 2, SemanticError: 2, RuntimeError: 1})[err.category] : 1;
    return { code, lines, error: known ? err.format() : String(err.message || err),
      line: err.span?.filePath === name ? err.span.start.line : null };
  }
}
