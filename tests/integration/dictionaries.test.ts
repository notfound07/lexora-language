import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExitCode, runCli } from '../../src/cli/cli.js';
import {
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError
} from '../../src/core/errors.js';
import { checkSource, runText } from '../../src/core/pipeline.js';
import { createSourceFromText } from '../../src/core/source.js';

describe('V0.2 Stage 5: Dictionaries and Objects', () => {
  it('1-2. supports empty dictionaries and basic dictionary literals', () => {
    const res = runText(
      [
        'Remember settings as {}',
        'Remember blank two as an empty dictionary',
        'Remember person as { name: "Rahul", age: 25 }',
        'Say settings',
        'Say the length of blank two',
        'Say person is { age: 25, name: "Rahul" }',
        'Say person'
      ].join('\n')
    );

    expect(res.output).toEqual([
      '{}',
      '0',
      'true',
      '{name: "Rahul", age: 25}'
    ]);
  });

  it('3-4. supports multiple key/value pairs and string, integer, decimal, boolean, and nothing values', () => {
    const res = runText(
      [
        'Remember record as {',
        '    name: "Ada",',
        '    "full-id": 1001,',
        '    ratio: 0.75,',
        '    active: true,',
        '    note: nothing',
        '}',
        'Say record\'s name',
        'Say record\'s ratio',
        'Say record\'s active',
        'Say record\'s note',
        'Say record'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Ada',
      '0.75',
      'true',
      'nothing',
      '{name: "Ada", "full-id": 1001, ratio: 0.75, active: true, note: nothing}'
    ]);
  });

  it('5-7. supports nested dictionaries, lists inside dictionaries, and dictionaries inside lists', () => {
    const res = runText(
      [
        'Remember person as {',
        '    name: "Rahul",',
        '    skills: ["TypeScript", "JavaScript"],',
        '    address: {',
        '        city: "Delhi",',
        '        country: "India"',
        '    }',
        '}',
        'Remember users as [',
        '    { name: "Ada", score: 10 },',
        '    { name: "Grace", score: 20 }',
        ']',
        'Say person\'s address\'s city',
        'Say the first item of person\'s skills',
        'Say item 2 of person\'s skills',
        'Say the length of person\'s skills',
        'For each u in users',
        '    Say "${u\'s name}:${u\'s score}"',
        'End'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Delhi',
      'TypeScript',
      'JavaScript',
      '2',
      'Ada:10',
      'Grace:20'
    ]);
  });

  it('8. supports single-line and multi-line dictionaries with comments, calls, natural lists, and blank lines', () => {
    const res = runText(
      [
        'Create a function called add two that accepts a and b',
        '    Return a + b',
        'End',
        'Remember single as { a: 1, b: 2 }',
        'Remember multi as {',
        '    # metadata comment',
        '    items: a list of 10, 20, 30,',
        '',
        '    sum: run add two with 4, 6,',
        '    first word: "hello" joined with " world"',
        '}',
        'Say single\'s a + single\'s b',
        'Say multi\'s items',
        'Say multi\'s sum',
        'Say multi\'s first word'
      ].join('\n')
    );

    expect(res.output).toEqual(['3', '[10, 20, 30]', '10', 'hello world']);
  });

  it('9-12. supports basic reads, chained reads, arithmetic expressions, has key, keys of, and interpolation', () => {
    const res = runText(
      [
        'Remember person as {',
        '    name: "Rahul",',
        '    age: 25,',
        '    address: {',
        '        city: "Delhi",',
        '        zone: { code: 11 }',
        '    }',
        '}',
        'Say person\'s name',
        'Say person\'s age',
        'Say person\'s address\'s city',
        'Say person\'s address\'s zone\'s code + 100',
        'Say "Name: ${person\'s name}"',
        'Say "Age next year: ${person\'s age + 1}"',
        'Say "Zone: ${person\'s address\'s city} (${person\'s address\'s zone\'s code})"',
        'Say person has key "age"',
        'Say person contains key "zip"',
        'Say the keys of person'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Rahul',
      '25',
      'Delhi',
      '111',
      'Name: Rahul',
      'Age next year: 26',
      'Zone: Delhi (11)',
      'true',
      'false',
      '["name", "age", "address"]'
    ]);
  });

  it('13-15. supports Set for updating existing keys, adding missing keys, and updating nested properties', () => {
    const res = runText(
      [
        'Remember person as {',
        '    name: "Rahul",',
        '    age: 25,',
        '    address: {',
        '        city: "Delhi"',
        '    }',
        '}',
        'Set person\'s age to 26',
        'Set person\'s city to "Mumbai"',
        'Set person\'s address\'s city to "New Delhi"',
        'Set person\'s address\'s pin to "110001"',
        'If true',
        '    Set person\'s active to true',
        'End',
        'Say person\'s age',
        'Say person\'s city',
        'Say person\'s address\'s city',
        'Say person\'s address\'s pin',
        'Say person\'s active'
      ].join('\n')
    );

    expect(res.output).toEqual(['26', 'Mumbai', 'New Delhi', '110001', 'true']);
  });

  it('16. raises LEX-RUN-009 for missing dictionary keys on reads and checks physical line span', () => {
    try {
      runText(['Remember person as { name: "Rahul" }', 'Say person\'s missing'].join('\n'), 'm.lex');
      expect.fail('Expected LEX-RUN-009 for missing key');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      const rt = err as LexoraRuntimeError;
      expect(rt.code).toBe('LEX-RUN-009');
      expect(rt.span?.start.line).toBe(2);
    }
  });

  it('17. rejects property access and mutation on non-dictionary values statically and dynamically', () => {
    // Statically known non-dictionary
    try {
      runText(['Remember n as 42', 'Say n\'s value'].join('\n'), 'static-non-dict.lex');
      expect.fail('Expected LEX-SEM-008');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraSemanticError);
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-008');
    }

    // Dynamic function argument non-dictionary on read
    try {
      runText(
        [
          'Create a function called read name that accepts obj',
          '    Return obj\'s name',
          'End',
          'Say run read name with 42'
        ].join('\n'),
        'dyn-read.lex'
      );
      expect.fail('Expected runtime non-dictionary error');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }

    // Dynamic function argument non-dictionary on Set
    try {
      runText(
        [
          'Create a function called update name that accepts obj',
          '    Set obj\'s name to "x"',
          'End',
          'Run update name with [1, 2]'
        ].join('\n'),
        'dyn-set.lex'
      );
      expect.fail('Expected runtime non-dictionary error on Set');
    } catch (err) {
      expect(err).toBeInstanceOf(LexoraRuntimeError);
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }
  });

  it('18. rejects invalid or missing intermediate nested properties cleanly on read and Set', () => {
    // Missing intermediate property on read -> LEX-RUN-009
    try {
      runText('Remember p as { name: "Rahul" }\nSay p\'s address\'s city');
      expect.fail('Expected LEX-RUN-009');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-009');
    }

    // Non-dictionary intermediate property on read -> LEX-RUN-002
    try {
      runText('Remember p as { age: 25 }\nSay p\'s age\'s digits');
      expect.fail('Expected LEX-RUN-002');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }

    // Missing intermediate property on Set -> LEX-RUN-009
    try {
      runText('Remember p as { name: "Rahul" }\nSet p\'s address\'s city to "Delhi"');
      expect.fail('Expected LEX-RUN-009');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-009');
    }

    // Non-dictionary intermediate property on Set -> LEX-RUN-002
    try {
      runText('Remember p as { age: 25 }\nSet p\'s age\'s unit to "years"');
      expect.fail('Expected LEX-RUN-002');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }
  });

  it('19-22. enforces deep value semantics on assignment, calls, returns, nested lists, and nested dicts', () => {
    const res = runText(
      [
        'Remember tags as ["v1"]',
        'Remember a as {',
        '    title: "doc",',
        '    tags: tags,',
        '    nested: { count: 1, inner tags: ["x"] }',
        '}',
        '# Mutating original list variable does not mutate dict entry',
        'Add "v2" to tags',
        '# Assignment copy isolation',
        'Remember b as a',
        'Set b\'s title to "copy"',
        'Set b\'s nested\'s count to 99',
        'Remember pulled tags as b\'s nested\'s inner tags',
        'Add "y" to pulled tags',
        'Set b\'s nested\'s inner tags to pulled tags',
        '# Function argument & return copy isolation',
        'Create a function called clone tweak that accepts d',
        '    Set d\'s title to "fn-copy"',
        '    Set d\'s nested\'s count to 500',
        '    Return d',
        'End',
        'Remember c as run clone tweak with a',
        'Set c\'s nested\'s count to 777',
        'Say a\'s title',
        'Say a\'s tags',
        'Say a\'s nested\'s count',
        'Say a\'s nested\'s inner tags',
        'Say b\'s title',
        'Say b\'s nested\'s count',
        'Say b\'s nested\'s inner tags',
        'Say c\'s nested\'s count'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'doc',
      '["v1"]',
      '1',
      '["x"]',
      'copy',
      '99',
      '["x", "y"]',
      '777'
    ]);
  });

  it('23. preserves standalone possessive-looking multi-word identifiers and nested possessive variables', () => {
    const res = runText(
      [
        'Remember the user\'s name as "Rahul"',
        'Say the user\'s name',
        'Set the user\'s name to "Ada"',
        'Say "Hello, ${the user\'s name}"',
        '',
        '# Disambiguates integer base + standalone possessive variable in same scope',
        'Remember box as 10',
        'Remember box\'s label as "fragile"',
        'Say box',
        'Say box\'s label',
        '',
        '# Possessive variable that itself holds a dictionary',
        'Remember team\'s lead as { name: "Grace" }',
        'Say team\'s lead\'s name',
        'Set team\'s lead\'s name to "Grace Hopper"',
        'Say team\'s lead\'s name'
      ].join('\n')
    );

    expect(res.output).toEqual([
      'Rahul',
      'Hello, Ada',
      '10',
      'fragile',
      'Grace',
      'Grace Hopper'
    ]);

    // Declaring standalone variable overlapping an existing dictionary prefix fails clearly
    try {
      runText(
        [
          'Remember person as { name: "Rahul" }',
          'Remember person\'s age as 25'
        ].join('\n')
      );
      expect.fail('Expected LEX-SEM-002');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-002');
    }

    // Dynamic function parameter shadows outer possessive-named variable deterministically
    try {
      runText(
        [
          'Remember item box\'s label as "outer"',
          'Create a function called check box that accepts item box',
          '    Say item box\'s label',
          'End',
          'Run check box with 42'
        ].join('\n')
      );
      expect.fail('Expected runtime error rather than falling back to outer variable');
    } catch (err) {
      expect((err as LexoraRuntimeError).code).toBe('LEX-RUN-002');
    }
  });

  it('24-25. reports helpful syntax and semantic diagnostics for malformed dictionaries and invalid targets', () => {
    const syntaxCases = [
      'Remember d as {\n    name: "Rahul"',
      'Remember d as { , }',
      'Remember d as { name: "Rahul", }',
      'Remember d as { name }',
      'Remember d as { name: }',
      'Remember d as { 123: "bad" }',
      'Remember d as { is: 1 }',
      'Remember d as { a: 1 b: 2 }',
      'Remember d as { "hello ${x}": 1 }',
      'Say person\'s',
      'Say \'s name',
      'Set [1, 2] to 3',
      'Set person\'s to 1',
      'Set { a: 1 }\'s a to 2'
    ];

    for (const bad of syntaxCases) {
      try {
        checkSource(createSourceFromText(bad, 'bad-dict.lex'));
        expect.fail(`Expected syntax error for:\n${bad}`);
      } catch (err) {
        expect(err).toBeInstanceOf(LexoraSyntaxError);
      }
    }

    // Multi-line dictionary error preserves exact offending line and sourceLine
    try {
      checkSource(
        createSourceFromText(
          ['Remember p as {', '    name: "Rahul",', '    age: * 5', '}'].join('\n'),
          'multi-dict-err.lex'
        )
      );
      expect.fail('Expected syntax error on line 3');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.span?.start.line).toBe(3);
      expect(syn.sourceLine).toBe('    age: * 5');
      expect(syn.format()).toContain('3 |     age: * 5');
    }

    // Undeclared base in Set & Read, invalid has key / keys of targets
    expect(() => runText('Set missing\'s a to 1')).toThrowError(LexoraSemanticError);
    expect(() => runText('Say missing\'s a')).toThrowError(LexoraSemanticError);
    expect(() => runText('Remember n as 5\nSay n has key "a"')).toThrowError(LexoraSemanticError);
    expect(() => runText('Remember d as { a: 1 }\nSay d has key 5')).toThrowError(LexoraSemanticError);
    expect(() => runText('Remember n as 5\nSay the keys of n')).toThrowError(LexoraSemanticError);
    expect(() => runText('Remember d as { a: 1 }\nAdd 1 to d')).toThrowError(LexoraSemanticError);
  });

  it('26. checks and runs examples/dictionaries.lex and examples/nested-dictionaries.lex via CLI', () => {
    const runEx = (file: string) => {
      const exPath = path.resolve(process.cwd(), 'examples', file);
      const out: string[] = [];
      const err: string[] = [];
      const checkCode = runCli(['check', exPath], {
        stdout: (l) => out.push(l),
        stderr: (l) => err.push(l)
      });
      expect(checkCode).toBe(ExitCode.Success);
      expect(err).toEqual([]);

      out.length = 0;
      const runCode = runCli(['run', exPath], {
        stdout: (l) => out.push(l),
        stderr: (l) => err.push(l)
      });
      expect(runCode).toBe(ExitCode.Success);
      expect(err).toEqual([]);
      return out;
    };

    expect(runEx('dictionaries.lex')).toEqual([
      'Empty settings count: 0',
      'Name: Rahul',
      'Age next year: 26',
      'Has city: true',
      'Has zip: false',
      'Updated: Rahul, 26, Engineer',
      'Keys: ["name", "age", "city", "active", "role"]',
      'Original city: Delhi',
      'Copy city: Mumbai'
    ]);

    expect(runEx('nested-dictionaries.lex')).toEqual([
      'Profile: Rahul from Delhi, India',
      'Top skill: TypeScript',
      'Moved to: New Delhi',
      'Caller city preserved: New Delhi',
      'Returned city: Bangalore',
      'Ada: Architect',
      'Grace: Compiler Lead'
    ]);
  });
});
