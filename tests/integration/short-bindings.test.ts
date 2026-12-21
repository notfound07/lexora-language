import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Interpreter, Lexer, Parser, SentenceNormalizer, createSourceFromText } from '../../src/index.js';
import { runText } from '../../src/core/pipeline.js';

function output(...lines: string[]) {
  return runText(lines.join('\n'), 'short.lex').output;
}

describe('short variable bindings', () => {
  it('runs the same program with no punctuation and with mixed syntax', () => {
    const plain = readFileSync('examples/plain-english.lex', 'utf8');
    const mixed = readFileSync('examples/mixed-syntax.lex', 'utf8');
    expect(plain).toMatch(/^[a-zA-Z0-9\s]+$/);
    const expected = ['Welcome to Lexora', 'Aman', 'You are an adult', 'apples', 'oranges'];
    expect(runText(plain).output).toEqual(expected);
    expect(runText(mixed).output).toEqual(expected);
  });

  it('uses the entire bare phrase and leaves quoted values literal', () => {
    expect(output(
      'Aman is Aman Bhatt',
      'name = Aman',
      'Say name',
      'Say "name"',
      'Say Hello Aman!',
      'Say Hello, Aman!',
      'Say Hello',
      'name is "Aman"',
      'Say name',
      "name = 'Aman'",
      'Say name',
      'Say "Hello, Aman!"'
    )).toEqual(['Aman Bhatt', 'name', 'Hello Aman', 'Hello, Aman', 'Hello', 'Aman', 'Aman', 'Hello, Aman!']);
  });

  it('supports word-only text, comparison, calls, lists and updates', () => {
    expect(output(
      'Define function greet with person',
      '    If person is Aman',
      '        Return Welcome to Lexora',
      '    End',
      '    Return Welcome',
      'End',
      'Remember visitor as Raj',
      'Set visitor to Aman',
      'Say run greet with visitor',
      'Say run greet with Raj',
      'items is a list of red and green and blue',
      'Add orange to items',
      'Say item 2 of items',
      'Say items contains orange',
      'Say You are under 18',
      'Say visitor joined with Bhatt'
    )).toEqual(['Welcome to Lexora', 'Welcome', 'green', 'true', 'You are under 18', 'AmanBhatt']);
  });

  it('does not leak a local value into an unquoted message', () => {
    expect(output('If true', '    secret = Aman', 'End', 'Say secret')).toEqual(['secret']);
  });

  it('distinguishes English sentences from operations on variables', () => {
    expect(output(
      'Say This is Lexora',
      'Say Hello and welcome',
      'name = Aman',
      'Say name is Aman',
      'ready is true',
      'active is false',
      'Say ready and active',
      'Say "name is Aman"'
    )).toEqual(['This is Lexora', 'Hello and welcome', 'true', 'false', 'name is Aman']);
  });

  it.each(['', ';', ';;', '.', ',', '/', ':', '!', '?', '…', '।', '。'])(
    'accepts "%s" on blocks, output and updates',
    (end) => {
      expect(output(
        'count = 0' + end,
        'Repeat 2 times' + end,
        '    Add 1 to count' + end,
        'End' + end,
        'If count != 1' + end,
        '    Say count' + end,
        'End' + end,
        'Say Done' + end
      )).toEqual(['2', 'Done']);
    }
  );

  it('retains multiline arithmetic and boolean comparisons', () => {
    expect(output(
      'n = 5',
      'Remember valid as 10 /',
      'n is 2',
      'If valid and',
      'n is 5',
      '    Say Correct',
      'End'
    )).toEqual(['Correct']);
  });

  it.each([
    ['my name is "Aman"', 'my name', 'Aman'],
    ['name is Aman', 'name', 'Aman'],
    ['name = Aman', 'name', 'Aman'],
    ["name='Aman'", 'name', 'Aman'],
    ['full name IS Aman Bhatt', 'full name', 'Aman Bhatt']
  ])('accepts %s', (statement, name, expected) => {
    expect(output(statement, `Say ${name}`)).toEqual([expected]);
  });

  it('creates once and updates the nearest binding while preserving multi-word names', () => {
    expect(output(
      'my name is "Aman"',
      'name is Aman',
      'name = Neha',
      'If name is "Neha"',
      '    name is Priya',
      'End',
      'Say my name',
      'Say name',
      'Set name to "Raj"',
      'Say name'
    )).toEqual(['Aman', 'Priya', 'Raj']);
  });

  it.each(['', ';', ';;', '.', ',', '/', ';;.,/'])('allows the assignment ending "%s"', (ending) => {
    for (const value of ['Aman', '"Aman"', "'Aman'"]) {
      expect(output(
        `name is ${value}${ending} # comment`,
        `other = ${value}${ending}`,
        'Say name',
        'Say other'
      )).toEqual(['Aman', 'Aman']);
    }
  });

  it('keeps punctuation in strings, decimals, list items and arithmetic', () => {
    expect(output(
      'message = "Hello, Aman; ./";',
      'cost is 15.5 / 2.',
      'values = [1, 2, 3],',
      'parts = a list of 1,',
      '    2, 3',
      'ratio = 12 /',
      '    4',
      'report =',
      '    "${message} ${cost}"',
      'Say report',
      'Say values',
      'Say parts',
      'Say ratio'
    )).toEqual(['Hello, Aman; ./ 7.75', '[1, 2, 3]', '[1, 2, 3]', '3']);
  });

  it('accepts optional endings on the original explicit variable commands', () => {
    expect(output(
      'Remember score as 1;',
      'Let bonus be 2,',
      'Set score to score + bonus/',
      'Say score'
    )).toEqual(['3']);
  });

  it('copies visible variables by value and keeps names case-sensitive', () => {
    expect(output(
      'Remember Aman as [1, 2]',
      'copy = Aman',
      'Add 3 to Aman',
      'other is Aman',
      'literal is aman',
      'Say copy',
      'Say other',
      'Say literal'
    )).toEqual(['[1, 2]', '[1, 2, 3]', 'aman']);
  });

  it('resolves parameters, loop variables and outer assignments in lexical scope', () => {
    expect(output(
      'total = 0',
      'Define function accumulate with numbers',
      '    For each n in numbers',
      '        amount is n',
      '        total = total plus amount',
      '    End',
      'End',
      'Run accumulate with [2, 3, 4]',
      'Say total'
    )).toEqual(['9']);
  });

  it('keeps a later declaration from changing a previously defined function', () => {
    expect(output(
      'Define function greet',
      '    label is Aman',
      '    Say label',
      'End',
      'Aman = 42',
      'label is outside',
      'Run greet',
      'Say label'
    )).toEqual(['Aman', 'outside']);
  });

  it('also resolves bare names when the interpreter runs a parsed program directly', () => {
    const source = createSourceFromText('name = Aman\nother is name\nname = Raj\nSay other\nSay name');
    const lines = new SentenceNormalizer().normalize(new Lexer().tokenize(source));
    const program = new Parser().parse(lines);
    const printed: string[] = [];
    new Interpreter({ output: (line) => printed.push(line) }).execute(program);
    expect(printed).toEqual(['Aman', 'Raj']);
  });

  it.each(['math = Aman', 'label is math', 'Say math'])('protects imported namespaces in %s', (line) => {
    const source = 'Import math from "modules/math.lex"\n' + line;
    expect(() => runText(source, 'examples/short.lex')).toThrowError(
      expect.objectContaining({ code: 'LEX-SEM-011' })
    );
  });

  it('preserves expressions, types, function defaults and comparison syntax', () => {
    expect(output(
      'Define function double with amount = 2',
      '    Return amount * 2',
      'End',
      'age = 10 + 2 * 4',
      'adult is age is at least 18',
      'ready is true',
      'person = {name: "Aman", age: age}',
      'If adult and ready',
      '    Say age is 18',
      '    Say person\'s name',
      '    Say run double',
      'End'
    )).toEqual(['true', 'Aman', '4']);
  });

  it.each([
    ['name is', 'LEX-SYN-010'],
    ['name =', 'LEX-SYN-010'],
    ['name = ;;', 'LEX-SYN-010'],
    ['name is\nother is Aman', 'LEX-SYN-010'],
    ['name = Aman; other = 3', 'LEX-SYN-011'],
    ['name = "Aman', 'LEX-SYN-001'],
    ['Say (missing)', 'LEX-SEM-001'],
    ['Remember name as (missing)', 'LEX-SEM-001'],
    ['name = missing + 1', 'LEX-SEM-001'],
    ['name = (missing)', 'LEX-SEM-001'],
    ['name = 3\nname is Aman', 'LEX-SEM-008'],
    ['name = Aman\nRemember name as 5', 'LEX-SEM-002'],
    ['If true\n    secret = Aman\nEnd\nSay (secret)', 'LEX-SEM-001'],
    ['age = 18\nIf age = 18\nEnd', 'LEX-SYN-011'],
    ['name = Aman = Raj', 'LEX-SYN-011']
  ])('keeps diagnostics for %s', (program, code) => {
    expect(() => runText(program)).toThrowError(expect.objectContaining({ code }));
  });
});
