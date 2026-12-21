import { describe, expect, it } from 'vitest';
import { LexoraSemanticError } from '../../src/core/errors.js';
import { createSourceFromText } from '../../src/core/source.js';
import { Lexer } from '../../src/lexer/lexer.js';
import { SentenceNormalizer } from '../../src/normalizer/normalizer.js';
import { Parser } from '../../src/parser/parser.js';
import { SemanticAnalyzer } from '../../src/semantic/analyzer.js';
import { TYPE_INTEGER, TYPE_STRING } from '../../src/semantic/scopes.js';

function analyzeProgram(text: string) {
  const source = createSourceFromText(text, 'sem.lex');
  const lines = new Lexer().tokenize(source);
  const norm = new SentenceNormalizer().normalize(lines);
  const program = new Parser().parse(norm, source.filePath);
  const analyzer = new SemanticAnalyzer([
    { name: 'uppercase', params: ['text'], returnType: TYPE_STRING },
    { name: 'abs', params: ['number'], returnType: TYPE_INTEGER }
  ]);
  analyzer.analyze(program);
}

describe('semantic/SemanticAnalyzer', () => {
  it('accepts valid acceptance program, lexical shadowing, forward calls, and list inference', () => {
    expect(() =>
      analyzeProgram(
        [
          'Remember my name as "Rahul"',
          'Remember my age as 25',
          'Say "Welcome to Lexora"',
          'If my age is at least 18',
          '    Remember note as "Adult"',
          '    Say note',
          'Otherwise',
          '    Remember note as "Minor"',
          '    Say note',
          'End if',
          'Add 5 to my age',
          'Show my age'
        ].join('\n')
      )
    ).not.toThrow();

    expect(() =>
      analyzeProgram(
        [
          'Say run double with 5',
          'Create a function called double that accepts n',
          '    Return n * 2',
          'End function'
        ].join('\n')
      )
    ).not.toThrow();
  });

  it('enforces lexical block scoping (variables inside If/For/Function do not leak)', () => {
    expect(() =>
      analyzeProgram(
        [
          'If true',
          '    Remember secret as 42',
          'End if',
          'Say (secret)'
        ].join('\n')
      )
    ).toThrowError(LexoraSemanticError);

    try {
      analyzeProgram('If true\nRemember secret as 42\nEnd if\nSay (secret)');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-001');
    }
  });

  it('rejects duplicate variable declaration in the same scope and undeclared Set', () => {
    try {
      analyzeProgram('Remember x as 1\nRemember x as 2');
      expect.fail('Expected duplicate declaration error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-002');
      expect(sem.suggestion).toContain('Set x to');
    }

    try {
      analyzeProgram('Set missing to 10');
      expect.fail('Expected undeclared variable error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-001');
    }
  });

  it('validates function declarations, parameter uniqueness, arity, and Return placement', () => {
    try {
      analyzeProgram('Return 5');
      expect.fail('Expected Return outside function error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-007');
    }

    try {
      analyzeProgram('Create a function called f that accepts x and x\nEnd function');
      expect.fail('Expected duplicate parameter error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-006');
    }

    try {
      analyzeProgram(
        'Create a function called add that accepts a and b\nReturn a + b\nEnd function\nRun add with 1'
      );
      expect.fail('Expected arity error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-005');
    }

    try {
      analyzeProgram(
        'Create a function called add that accepts a and b\nReturn a + b\nEnd function\nRun add with 1 and 2'
      );
      expect.fail('Expected comma-separation hint');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-005');
      expect(sem.suggestion).toContain('commas');
    }
  });

  it('catches static type errors with actionable suggestions', () => {
    try {
      analyzeProgram('Say "Age: " + 25');
      expect.fail('Expected + type error');
    } catch (err) {
      const sem = err as LexoraSemanticError;
      expect(sem.code).toBe('LEX-SEM-008');
      expect(sem.suggestion).toContain('joined with');
    }

    try {
      analyzeProgram('If 10\nSay "nope"\nEnd if');
      expect.fail('Expected boolean condition type error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-008');
    }

    try {
      analyzeProgram('Repeat 2.5 times\nSay "hi"\nEnd repeat');
      expect.fail('Expected integer repeat count error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-008');
    }

    try {
      analyzeProgram('Remember s as "hello"\nFor each c in s\nSay c\nEnd for');
      expect.fail('Expected list iterable error');
    } catch (err) {
      expect((err as LexoraSemanticError).code).toBe('LEX-SEM-008');
    }
  });
});
