import { describe, expect, it } from 'vitest';
import {
  Interpreter,
  Lexer,
  LexoraRuntimeError,
  LexoraSemanticError,
  LexoraSyntaxError,
  Parser,
  SentenceNormalizer,
  checkSource,
  createSourceFromText,
  runSource,
  runText
} from '../../src/index.js';

function expectSyntaxError(source: string, code: string, messageFragment?: string | RegExp): void {
  expect(() => checkSource(createSourceFromText(source, 'test.lex'))).toThrowError(
    LexoraSyntaxError
  );
  try {
    checkSource(createSourceFromText(source, 'test.lex'));
  } catch (err) {
    const syn = err as LexoraSyntaxError;
    expect(syn.code).toBe(code);
    if (messageFragment) {
      if (typeof messageFragment === 'string') {
        expect(syn.message).toContain(messageFragment);
      } else {
        expect(syn.message).toMatch(messageFragment);
      }
    }
  }
}

function expectSemanticError(
  source: string,
  code: string,
  messageFragment?: string | RegExp
): void {
  expect(() => checkSource(createSourceFromText(source, 'test.lex'))).toThrowError(
    LexoraSemanticError
  );
  try {
    checkSource(createSourceFromText(source, 'test.lex'));
  } catch (err) {
    const sem = err as LexoraSemanticError;
    expect(sem.code).toBe(code);
    if (messageFragment) {
      if (typeof messageFragment === 'string') {
        expect(sem.message).toContain(messageFragment);
      } else {
        expect(sem.message).toMatch(messageFragment);
      }
    }
  }
}

describe('Lexora V0.2 Stage 6: Named and Optional Function Arguments', () => {
  it('supports declarations with and without called using either with or that accepts', () => {
    const { output } = runText(
      [
        'Create a function called greet_v1 that accepts name',
        '    Say "v1: ${name}"',
        'End function',
        '',
        'Define function greet_with with name',
        '    Say "with: ${name}"',
        'End',
        '',
        'Create function greet_accepts that accepts name',
        '    Say "accepts: ${name}"',
        'End',
        '',
        'Define a function ping',
        '    Say "pong"',
        'End',
        '',
        'Run greet_v1 with "A"',
        'Call greet_with with "B"',
        'Run greet_accepts with "C"',
        'Run ping'
      ].join('\n')
    );

    expect(output).toEqual(['v1: A', 'with: B', 'accepts: C', 'pong']);
  });

  it('evaluates named arguments regardless of parameter order in statements and expressions', () => {
    const { output } = runText(
      [
        'Define function format order with item, quantity, price',
        '    Return "${quantity}x ${item} = ${quantity * price}"',
        'End',
        '',
        'Remember line1 as run format order with price: 5, item: "Apple", quantity: 3',
        'Remember line2 as the result of calling format order with quantity: 2, price: 10, item: "Book"',
        'Say line1',
        'Say line2',
        '',
        'Define function subtract vals with first, second',
        '    Say first - second',
        'End',
        'Call subtract vals with second: 4, first: 10'
      ].join('\n')
    );

    expect(output).toEqual(['3x Apple = 15', '2x Book = 20', '6']);
  });

  it('supports optional parameters with defaults, partial overrides, and full overrides', () => {
    const { output } = runText(
      [
        'Define function greet with name, greeting = "Hello", mark = "!"',
        '    Say "${greeting}, ${name}${mark}"',
        'End',
        '',
        'Run greet with "Rahul"',
        'Run greet with "Rahul", "Welcome"',
        'Run greet with "Rahul", mark: "?"',
        'Run greet with mark: "...", greeting: "Hi", name: "Ada"',
        '',
        'Define function all optional with a = 1, b = 2, and c = 3',
        '    Return a + b + c',
        'End',
        'Say run all optional',
        'Say call all optional with c: 10'
      ].join('\n')
    );

    expect(output).toEqual([
      'Hello, Rahul!',
      'Welcome, Rahul!',
      'Hello, Rahul?',
      'Hi, Ada...',
      '6',
      '13'
    ]);
  });

  it('supports mixed positional and named arguments before named calls', () => {
    const { output } = runText(
      [
        'Define function describe task with title, owner = "unassigned", priority = "normal"',
        '    Return "${title} [${priority}] -> ${owner}"',
        'End',
        '',
        'Say run describe task with "Fix parser", priority: "high"',
        'Say run describe task with "Write docs", priority: "low", owner: "Maya"'
      ].join('\n')
    );

    expect(output).toEqual([
      'Fix parser [high] -> unassigned',
      'Write docs [low] -> Maya'
    ]);
  });

  it('supports rich default expressions, multi-word names, boolean defaults, and hoisted helpers', () => {
    const { output } = runText(
      [
        'Remember base prefix as "MSG"',
        '',
        'Define a function build badge with label text, count number = run default count, active flag = true and not false',
        '    Return { label: "${base prefix}: ${label text}", total: count number + 1, enabled: active flag }',
        'End',
        '',
        'Define function emit badge with label text, count number = run default count, active flag = true and not false',
        '    Say "${base prefix}: ${label text} | ${count number + 1} | ${active flag}"',
        'End',
        '',
        'Create function default count',
        '    Return 9',
        'End',
        '',
        'Remember res as run build badge with label text: "alerts"',
        'Say "${res\'s label} | ${res\'s total} | ${res\'s enabled}"',
        '',
        'Remember overridden as run build badge with label text: "quiet", active flag: (false and true), count number: 0',
        'Say "${overridden\'s label} | ${overridden\'s total} | ${overridden\'s enabled}"',
        '',
        'Run emit badge with count number: 1, active flag: false and true, label text: "stmt"'
      ].join('\n')
    );

    expect(output).toEqual([
      'MSG: alerts | 10 | true',
      'MSG: quiet | 1 | false',
      'MSG: stmt | 2 | false'
    ]);
  });

  it('evaluates defaults dynamically per call in closure scope and preserves value isolation', () => {
    const { output } = runText(
      [
        'Remember next id as 100',
        'Define function allocate with name, id = run next token, tags = ["base"], meta = { count: 0 }',
        '    Add name to tags',
        '    Set meta\'s count to id',
        '    Return { id: id, tags: tags, meta: meta }',
        'End',
        '',
        'Define function next token',
        '    Set next id to next id + 1',
        '    Return next id',
        'End',
        '',
        'Remember first as run allocate with "alpha"',
        'Remember second as run allocate with "beta", id: 999',
        'Remember third as run allocate with "gamma"',
        'Say "${first\'s id} | ${the length of first\'s tags} | ${first\'s meta\'s count}"',
        'Say "${second\'s id} | ${the length of second\'s tags} | ${second\'s meta\'s count}"',
        'Say "${third\'s id} | ${the length of third\'s tags} | ${third\'s meta\'s count}"'
      ].join('\n')
    );

    // second call passes explicit id: 999 so next token is NOT invoked for it;
    // list and dictionary defaults are freshly evaluated and cloned on every call.
    expect(output).toEqual([
      '101 | 2 | 101',
      '999 | 2 | 999',
      '102 | 2 | 102'
    ]);
  });

  it('isolates caller dictionaries and lists passed via named arguments and closure defaults', () => {
    const { output } = runText(
      [
        'Define function outer with prefix',
        '    Define function inner with item, tag = "[${prefix}]"',
        '        Say "${tag} ${item\'s name}"',
        '    End',
        '    Return nothing',
        'End',
        '',
        'Define function mutate payload with data = { score: 1 }, items = [10]',
        '    Set data\'s score to 99',
        '    Add 20 to items',
        '    Say data\'s score',
        '    Say the length of items',
        'End',
        '',
        'Remember original as { score: 5 }',
        'Remember list arg as [1]',
        'Run mutate payload with items: list arg, data: original',
        'Say original\'s score',
        'Say the length of list arg',
        'Run mutate payload'
      ].join('\n')
    );

    expect(output).toEqual(['99', '2', '5', '1', '99', '2']);

    const nested = runText(
      [
        'Define function build greeter with prefix',
        '    Define function inner with user, tag = "${prefix}:"',
        '        Say "${tag} ${user}"',
        '    End',
        '    Run inner with user: "Rahul"',
        '    Set prefix to "NEW"',
        '    Run inner with "Ada"',
        'End',
        'Run build greeter with "INFO"'
      ].join('\n')
    );
    expect(nested.output).toEqual(['INFO: Rahul', 'NEW: Ada']);
  });

  it('supports named arguments on built-in standard library functions and multi-line calls/declarations', () => {
    const { output } = runText(
      [
        'Remember joined as run join with separator: "-", items: ["x", "y", "z"]',
        'Say joined',
        'Say run power with exponent: 3, base: 2',
        '',
        'Define function make card with',
        '    title =',
        '        "Untitled",',
        '    width = 10,',
        '    # default label',
        '    border = "|"',
        '    Return "${border}${title}:${width}${border}"',
        'End',
        '',
        'Run make card with',
        '    border: "[",',
        '    title:',
        '        "Card"',
        'Say run make card with border:',
        '    "#",',
        '    width: 42'
      ].join('\n')
    );

    expect(output).toEqual(['x-y-z', '8', '#Untitled:42#']);
  });

  it('handles named CallExpr alongside dictionaries cleanly', () => {
    const { output } = runText(
      [
        'Define function pair with first, second = 10',
        '    Return "${first}:${second}"',
        'End',
        '',
        'Remember bundle as {',
        '    from_call: (run pair with second: 99, first: 1),',
        '    count: 2',
        '}',
        'Say bundle\'s from_call',
        'Say bundle\'s count'
      ].join('\n')
    );

    expect(output).toEqual(['1:99', '2']);
  });

  it('enforces recursion limits when optional defaults recurse infinitely', () => {
    const sourceText = [
      'Define function loop with x = run loop',
      '    Return x',
      'End',
      'Say run loop'
    ].join('\n');
    const ast = checkSource(createSourceFromText(sourceText, 'rec.lex')).program;

    expect(() =>
      runSource(createSourceFromText(sourceText, 'rec.lex'), { maxRecursionDepth: 5 })
    ).toThrowError(LexoraRuntimeError);

    expect(ast.statements[0]?.kind).toBe('FunctionDeclaration');
  });

  it('rejects invalid named arguments at runtime even when Interpreter runs directly without analyzer', () => {
    const src = createSourceFromText(
      ['Define function greet with name', '    Say name', 'End', 'Run greet with who: "Ada"'].join(
        '\n'
      ),
      'runtime-check.lex'
    );
    const lexed = new Lexer().tokenize(src);
    const normalized = new SentenceNormalizer().normalize(lexed);
    const program = new Parser().parse(normalized, 'runtime-check.lex');

    try {
      new Interpreter().execute(program);
      expect.fail('Expected runtime argument error');
    } catch (err) {
      const runErr = err as LexoraRuntimeError;
      expect(runErr.code).toBe('LEX-RUN-008');
      expect(runErr.message).toContain("no parameter named 'who'");
    }
  });

  it('rejects semantic errors: required after optional, positional after named, duplicate, unknown, missing required', () => {
    // Required parameter after optional
    expectSemanticError(
      [
        'Define function bad with a = 1, b',
        '    Return a',
        'End'
      ].join('\n'),
      'LEX-SEM-010',
      /Required parameter 'b' cannot appear after optional parameter 'a'/
    );

    // Positional after named (CallStatement and CallExpr)
    expectSemanticError(
      [
        'Define function f with a, b',
        '    Return a',
        'End',
        'Run f with a: 1, 2'
      ].join('\n'),
      'LEX-SEM-010',
      'Positional argument cannot appear after named argument'
    );

    expectSemanticError(
      [
        'Define function f with a, b',
        '    Return a',
        'End',
        'Say run f with b: 2, 1'
      ].join('\n'),
      'LEX-SEM-010',
      'Positional argument cannot appear after named argument'
    );

    // Unknown named argument
    expectSemanticError(
      [
        'Define function f with a, b',
        '    Return a',
        'End',
        'Run f with c: 3, a: 1'
      ].join('\n'),
      'LEX-SEM-010',
      "no parameter named 'c'"
    );

    // Duplicate named argument
    expectSemanticError(
      [
        'Define function f with a, b',
        '    Return a',
        'End',
        'Run f with a: 1, b: 2, a: 3'
      ].join('\n'),
      'LEX-SEM-010',
      "Parameter 'a' received multiple arguments"
    );

    // Duplicate positional + named
    expectSemanticError(
      [
        'Define function f with a, b',
        '    Return a',
        'End',
        'Run f with 1, a: 2'
      ].join('\n'),
      'LEX-SEM-010',
      "Parameter 'a' received multiple arguments"
    );

    // Missing required argument with named/optional calls
    expectSemanticError(
      [
        'Define function f with a, b = 2',
        '    Return a',
        'End',
        'Run f with b: 5'
      ].join('\n'),
      'LEX-SEM-010',
      "Missing required argument for parameter 'a'"
    );

    expectSemanticError(
      [
        'Define function f with a, b = 2',
        '    Return a',
        'End',
        'Run f'
      ].join('\n'),
      'LEX-SEM-010',
      "Missing required argument for parameter 'a'"
    );

    // Too many arguments still raises LEX-SEM-005
    expectSemanticError(
      [
        'Define function f with a, b = 2',
        '    Return a',
        'End',
        'Run f with 1, 2, 3'
      ].join('\n'),
      'LEX-SEM-005',
      '1 to 2 argument(s)'
    );

    // Default expression cannot reference sibling parameter or missing variable
    expectSemanticError(
      [
        'Define function f with a, b = a',
        '    Return b',
        'End'
      ].join('\n'),
      'LEX-SEM-001',
      "'a' is not defined"
    );

    expectSemanticError(
      [
        'Define function f with a = missing var',
        '    Return a',
        'End'
      ].join('\n'),
      'LEX-SEM-001',
      "'missing var' is not defined"
    );
  });

  it('rejects malformed default syntax and named argument syntax cleanly', () => {
    expectSyntaxError('Define function bad with name =\n    Say 1\nEnd', 'LEX-SYN-010');
    expectSyntaxError('Define function bad with name =', 'LEX-SYN-010', "default value expression after '='");
    expectSyntaxError('Define function bad with = 10\nEnd', 'LEX-SYN-007', "parameter name before '='");
    expectSyntaxError('Define function bad with \nEnd', 'LEX-SYN-010');
    expectSyntaxError('Define function with x\nEnd', 'LEX-SYN-007', 'Expected a function name');
    expectSyntaxError('Run f with : 10', 'LEX-SYN-010', "parameter name before ':'");
    expectSyntaxError('Run f with then: 10', 'LEX-SYN-007', 'reserved Lexora keyword');
    expectSyntaxError('Run f with true: 10', 'LEX-SYN-007', 'Invalid named argument label');
    expectSyntaxError('Run f with is: 10', 'LEX-SYN-007', 'Invalid named argument label');
    expectSyntaxError('Run f with 123: 10', 'LEX-SYN-007', 'Invalid named argument label');
    expectSyntaxError('Run f with name:', 'LEX-SYN-010', "Expected a value expression after ':'");
    expectSyntaxError('Run f with name: , other: 2', 'LEX-SYN-010', "Expected a value expression after ':'");
  });
});
