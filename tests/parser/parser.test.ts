import { describe, expect, it } from 'vitest';
import { countStatements, walkExpression } from '../../src/ast/visitor.js';
import { LexoraSyntaxError } from '../../src/core/errors.js';
import { createSourceFromText } from '../../src/core/source.js';
import { Lexer } from '../../src/lexer/lexer.js';
import { SentenceNormalizer } from '../../src/normalizer/normalizer.js';
import { Parser } from '../../src/parser/parser.js';

function parseProgram(text: string) {
  const source = createSourceFromText(text, 'test.lex');
  const lines = new Lexer().tokenize(source);
  const norm = new SentenceNormalizer().normalize(lines);
  return new Parser().parse(norm, source.filePath);
}

describe('ast & parser', () => {
  it('parses the full Initial Acceptance Program into exact AST nodes', () => {
    const program = parseProgram(
      [
        'Remember my name as "Rahul"',
        'Remember my age as 25',
        'Say "Welcome to Lexora"',
        'If my age is at least 18',
        '    Say "You are an adult"',
        'Otherwise',
        '    Say "You are under 18"',
        'End if',
        'Add 5 to my age',
        'Show my age'
      ].join('\n')
    );

    expect(program.statements).toHaveLength(6);
    expect(countStatements(program)).toBe(8);
    expect(program.statements[0]).toMatchObject({
      kind: 'VarDeclarationStatement',
      name: 'my name',
      initializer: { kind: 'StringLiteral', value: 'Rahul' }
    });
    expect(program.statements[3]).toMatchObject({
      kind: 'IfStatement',
      branches: [
        {
          condition: {
            kind: 'BinaryExpr',
            operator: '>=',
            left: { kind: 'IdentifierExpr', name: 'my age' },
            right: { kind: 'IntegerLiteral', value: 18 }
          }
        }
      ]
    });
    expect(program.statements[4]).toMatchObject({
      kind: 'AddToStatement',
      target: 'my age',
      value: { kind: 'IntegerLiteral', value: 5 }
    });
  });

  it('respects operator precedence and parentheses in expressions', () => {
    const program = parseProgram('Remember x as 2 + 3 * 4');
    const decl = program.statements[0]!;
    expect(decl.kind).toBe('VarDeclarationStatement');
    if (decl.kind === 'VarDeclarationStatement') {
      expect(decl.initializer).toMatchObject({
        kind: 'BinaryExpr',
        operator: '+',
        left: { kind: 'IntegerLiteral', value: 2 },
        right: {
          kind: 'BinaryExpr',
          operator: '*',
          left: { kind: 'IntegerLiteral', value: 3 },
          right: { kind: 'IntegerLiteral', value: 4 }
        }
      });

      const visited: string[] = [];
      walkExpression(decl.initializer, (n) => visited.push(n.kind));
      expect(visited).toEqual([
        'BinaryExpr',
        'IntegerLiteral',
        'BinaryExpr',
        'IntegerLiteral',
        'IntegerLiteral'
      ]);
    }
  });

  it('parses functions, calls, loops, lists, and indexed access', () => {
    const program = parseProgram(
      [
        'Create a function called add numbers that accepts a, b, and c',
        '    Return a + b + c',
        'End function',
        'Remember nums as a list of 10, 20, and 30',
        'Remember first one as the first item of nums',
        'Remember second one as item 2 of nums',
        'Remember len as the length of nums',
        'Remember total as the result of running add numbers with 1, 2, 3',
        'For each n in nums',
        '    Say n',
        'End for',
        'Repeat 2 times',
        '    Run add numbers with 1, 2, 3',
        'End repeat'
      ].join('\n')
    );

    expect(program.statements).toHaveLength(8);
    expect(program.statements[0]).toMatchObject({
      kind: 'FunctionDeclaration',
      name: 'add numbers',
      params: [{ name: 'a' }, { name: 'b' }, { name: 'c' }]
    });
    expect(program.statements[2]).toMatchObject({
      kind: 'VarDeclarationStatement',
      initializer: { kind: 'ListAccessExpr', mode: 'first' }
    });
    expect(program.statements[3]).toMatchObject({
      kind: 'VarDeclarationStatement',
      initializer: { kind: 'ListAccessExpr', mode: 'index' }
    });
    expect(program.statements[4]).toMatchObject({
      kind: 'VarDeclarationStatement',
      initializer: { kind: 'LengthExpr' }
    });
    expect(program.statements[5]).toMatchObject({
      kind: 'VarDeclarationStatement',
      initializer: { kind: 'CallExpr', callee: 'add numbers' }
    });
  });

  it('allows natural nouns like item, list, length, count as variable identifiers', () => {
    const program = parseProgram(
      [
        'Remember item as "book"',
        'Remember list as [1, 2]',
        'For each item in list',
        '    Say item',
        'End for'
      ].join('\n')
    );
    expect(program.statements).toHaveLength(3);
  });

  it('reports helpful syntax errors for mismatched blocks, missing keywords, and invalid syntax', () => {
    expect(() => parseProgram('If true\nSay "hi"')).toThrowError(LexoraSyntaxError);
    try {
      parseProgram('If true\nSay "hi"');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-009');
      expect(syn.suggestion).toContain('End if');
    }

    try {
      parseProgram('If true\nEnd repeat');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-008');
    }

    try {
      parseProgram('Remember my age 25');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-006');
    }

    try {
      parseProgram('Remember and as 5');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-007');
    }

    try {
      parseProgram('Say add(1, 2)');
    } catch (err) {
      const syn = err as LexoraSyntaxError;
      expect(syn.code).toBe('LEX-SYN-010');
      expect(syn.suggestion).toContain('run');
    }

    try {
      parseProgram('Say "hello": "world"');
      expect.fail('Expected an unexpected colon error');
    } catch (err) {
      expect((err as LexoraSyntaxError).code).toBe('LEX-SYN-011');
    }
  });

  it('parses optional parameter defaults and named/mixed call arguments cleanly', () => {
    const program = parseProgram(
      [
        'Define function greet with name, greeting = "Hello", mark = "!"',
        '    Return greeting',
        'End',
        'Run greet with "Rahul", mark: "?"',
        'Say run greet with greeting: "Hi", name: "Ada"'
      ].join('\n')
    );

    expect(program.statements[0]).toMatchObject({
      kind: 'FunctionDeclaration',
      name: 'greet',
      params: [
        { name: 'name' },
        { name: 'greeting', defaultValue: { kind: 'StringLiteral', value: 'Hello' } },
        { name: 'mark', defaultValue: { kind: 'StringLiteral', value: '!' } }
      ]
    });

    expect(program.statements[1]).toMatchObject({
      kind: 'CallStatement',
      callee: 'greet',
      args: [
        { value: { kind: 'StringLiteral', value: 'Rahul' } },
        { name: 'mark', value: { kind: 'StringLiteral', value: '?' } }
      ]
    });

    expect(program.statements[2]).toMatchObject({
      kind: 'OutputStatement',
      expression: {
        kind: 'CallExpr',
        callee: 'greet',
        args: [
          { name: 'greeting', value: { kind: 'StringLiteral', value: 'Hi' } },
          { name: 'name', value: { kind: 'StringLiteral', value: 'Ada' } }
        ]
      }
    });
  });

  it('parses Import statements, qualified module calls, and malformed import syntax errors', () => {
    const program = parseProgram(
      [
        'Import math from "math.lex"',
        'Import text tools from "./utils/text-tools.lex"',
        'Run math\'s ping',
        'Say run text tools\'s make badge with "Hello"'
      ].join('\n')
    );

    expect(program.statements[0]).toMatchObject({
      kind: 'ImportStatement',
      alias: 'math',
      modulePath: 'math.lex'
    });
    expect(program.statements[1]).toMatchObject({
      kind: 'ImportStatement',
      alias: 'text tools',
      modulePath: './utils/text-tools.lex'
    });
    expect(program.statements[2]).toMatchObject({
      kind: 'CallStatement',
      moduleAlias: 'math',
      callee: 'ping',
      args: []
    });
    expect(program.statements[3]).toMatchObject({
      kind: 'OutputStatement',
      expression: {
        kind: 'CallExpr',
        moduleAlias: 'text tools',
        callee: 'make badge',
        args: [{ value: { kind: 'StringLiteral', value: 'Hello' } }]
      }
    });

    expect(() => parseProgram('Import')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Import math "math.lex"')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Import math from')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Import math from math.lex')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Import math from "${dir}/math.lex"')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Import math from "math.lex" extra')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Run a\'s b\'s c')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Say run math\'s')).toThrowError(LexoraSyntaxError);
    expect(() => parseProgram('Say run a\'s b\'s c')).toThrowError(LexoraSyntaxError);
  });
});
