import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bindCallArguments,
  validateFunctionParameters
} from '../../src/core/argument-binder.js';
import {
  LexoraError,
  LexoraIOError,
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError
} from '../../src/core/errors.js';
import {
  SourceFile,
  createSourceFromText,
  normalizeSourceText,
  readSourceFileSync
} from '../../src/core/source.js';
import { createLocation, createSpan, mergeSpans } from '../../src/core/types.js';

describe('core/source', () => {
  it('normalizes CRLF, CR, and UTF-8 BOM consistently', () => {
    const raw = '\uFEFFSay "Hi"\r\nRemember x as 1\rShow x';
    expect(normalizeSourceText(raw)).toBe('Say "Hi"\nRemember x as 1\nShow x');

    const source = createSourceFromText(raw, 'sample.lex');
    expect(source.lineCount).toBe(3);
    expect(source.getLine(1)).toBe('Say "Hi"');
    expect(source.getLine(2)).toBe('Remember x as 1');
    expect(source.getLine(3)).toBe('Show x');
    expect(source.getLine(0)).toBeUndefined();
    expect(source.getLine(4)).toBeUndefined();
  });

  it('reads valid .lex files from disk and rejects invalid paths/extensions', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexora-core-'));
    try {
      const validFile = path.join(tmpDir, 'hello.lex');
      fs.writeFileSync(validFile, 'Say "Hello"\r\n', 'utf8');

      const source = readSourceFileSync(validFile);
      expect(source).toBeInstanceOf(SourceFile);
      expect(source.getLine(1)).toBe('Say "Hello"');

      const wrongExt = path.join(tmpDir, 'hello.txt');
      fs.writeFileSync(wrongExt, 'Say "Hello"', 'utf8');
      expect(() => readSourceFileSync(wrongExt)).toThrowError(LexoraIOError);
      try {
        readSourceFileSync(wrongExt);
      } catch (err) {
        expect((err as LexoraIOError).code).toBe('LEX-IO-003');
      }

      const missingFile = path.join(tmpDir, 'missing.lex');
      expect(() => readSourceFileSync(missingFile)).toThrowError(LexoraIOError);
      try {
        readSourceFileSync(missingFile);
      } catch (err) {
        expect((err as LexoraIOError).code).toBe('LEX-IO-001');
      }

      expect(() => readSourceFileSync(`${tmpDir}.lex`, { requireExtension: false })).toThrowError(
        LexoraIOError
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('core/errors', () => {
  it('formats error location, source line highlight, and suggestion', () => {
    const source = createSourceFromText('Remember my age 25', 'app.lex');
    const span = createSpan('app.lex', createLocation(1, 17, 16), createLocation(1, 19, 18));
    const err = new LexoraSyntaxError(
      'LEX-SYN-006',
      "Expected 'as' after variable name.",
      span,
      "Write 'Remember my age as 25'."
    );

    expect(err).toBeInstanceOf(LexoraError);
    expect(err).toBeInstanceOf(LexoraSyntaxError);

    const formatted = err.format((n) => source.getLine(n));
    expect(formatted).toContain('[SyntaxError LEX-SYN-006] app.lex:1:17');
    expect(formatted).toContain('1 | Remember my age 25');
    expect(formatted).toContain('^^');
    expect(formatted).toContain("Suggestion: Write 'Remember my age as 25'.");
  });

  it('supports SemanticError, RuntimeError, and span merging', () => {
    const s1 = createSpan('a.lex', createLocation(2, 1, 10), createLocation(2, 5, 14));
    const s2 = createSpan('a.lex', createLocation(2, 6, 15), createLocation(2, 10, 19));
    const merged = mergeSpans(s1, s2);
    expect(merged.start.column).toBe(1);
    expect(merged.end.column).toBe(10);

    const sem = new LexoraSemanticError('LEX-SEM-001', 'Undefined variable', merged);
    const run = new LexoraRuntimeError('LEX-RUN-001', 'Division by zero', merged);
    expect(sem.category).toBe('SemanticError');
    expect(run.category).toBe('RuntimeError');
  });
});

describe('core/argument-binder', () => {
  const span = createSpan('test.lex', createLocation(1, 1, 0), createLocation(1, 10, 9));

  it('validates parameter uniqueness and required-before-optional ordering', () => {
    expect(() =>
      validateFunctionParameters('greet', [
        { name: 'name', hasDefault: false, span },
        { name: 'greeting', hasDefault: true, span }
      ])
    ).not.toThrow();

    try {
      validateFunctionParameters('bad_dup', [
        { name: 'a', hasDefault: false, span },
        { name: 'a', hasDefault: true, span }
      ]);
      expect.fail('Expected duplicate param error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-006');
    }

    try {
      validateFunctionParameters('bad_order', [
        { name: 'a', hasDefault: true, span },
        { name: 'b', hasDefault: false, span }
      ]);
      expect.fail('Expected parameter order error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-010');
      expect(sem.message).toContain("Required parameter 'b' cannot appear after optional parameter 'a'");
    }
  });

  it('binds positional, named, mixed, and default slots and reports binding errors deterministically', () => {
    const params = [
      { name: 'name', hasDefault: false, span },
      { name: 'greeting', hasDefault: true, span },
      { name: 'punctuation', hasDefault: true, span }
    ];

    const bound = bindCallArguments(
      'greet',
      params,
      [
        { span },
        { name: 'punctuation', nameSpan: span, span }
      ],
      span
    );
    expect(bound.map((s) => `${s.param.name}:${s.source}`)).toEqual([
      'name:argument',
      'greeting:default',
      'punctuation:argument'
    ]);

    expect(() =>
      bindCallArguments(
        'greet',
        params,
        [
          { name: 'greeting', span },
          { span }
        ],
        span
      )
    ).toThrowError(/Positional argument cannot appear after named argument/);

    expect(() =>
      bindCallArguments('greet', params, [{ name: 'missing', span }], span)
    ).toThrowError(/has no parameter named 'missing'/);

    expect(() =>
      bindCallArguments(
        'greet',
        params,
        [{ span }, { name: 'name', span }],
        span
      )
    ).toThrowError(/received multiple arguments/);

    expect(() =>
      bindCallArguments(
        'greet',
        params,
        [{ name: 'greeting', span }],
        span,
        { mode: 'runtime' }
      )
    ).toThrowError(LexoraRuntimeError);
  });
});
