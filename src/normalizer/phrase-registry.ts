export type StatementIntent =
  | 'OUTPUT'
  | 'DECLARE_VAR'
  | 'DECLARE_VAR_LET'
  | 'ASSIGN_VAR'
  | 'ADD_TO'
  | 'APPEND_TO'
  | 'INCREASE_BY'
  | 'SUBTRACT_FROM'
  | 'DECREASE_BY'
  | 'MULTIPLY_BY'
  | 'DIVIDE_BY'
  | 'IF_START'
  | 'ELSE_IF'
  | 'ELSE'
  | 'END_IF'
  | 'REPEAT_START'
  | 'END_REPEAT'
  | 'FOR_EACH_START'
  | 'END_FOR'
  | 'FUNC_DECL'
  | 'END_FUNC'
  | 'CALL_STMT'
  | 'RETURN';

export type ExpressionPhraseKind =
  | 'OP_GTE'
  | 'OP_LTE'
  | 'OP_NEQ'
  | 'OP_GT'
  | 'OP_LT'
  | 'OP_EQ'
  | 'OP_CONTAINS'
  | 'OP_PLUS'
  | 'OP_MINUS'
  | 'OP_MUL'
  | 'OP_DIV'
  | 'OP_MOD'
  | 'OP_CONCAT'
  | 'OP_AND'
  | 'OP_OR'
  | 'OP_NOT'
  | 'BOOL_TRUE'
  | 'BOOL_FALSE'
  | 'NOTHING'
  | 'EMPTY_LIST'
  | 'LIST_OF'
  | 'FIRST_ITEM'
  | 'LAST_ITEM'
  | 'LENGTH_OF'
  | 'CALL_EXPR'
  | 'AS_TEXT'
  | 'AS_INTEGER'
  | 'AS_DECIMAL';

export interface StatementPhrasePattern {
  readonly words: readonly string[];
  readonly intent: StatementIntent;
  readonly isBlockHeader: boolean;
  readonly isBlockCloser: boolean;
  readonly canonical: string;
}

export interface ExpressionPhrasePattern {
  readonly words: readonly string[];
  readonly kind: ExpressionPhraseKind;
  readonly canonical: string;
}

export interface UnsupportedPhraseHint {
  readonly words: readonly string[];
  readonly message: string;
  readonly suggestion: string;
}

/**
 * Reserved keywords that cannot be used inside user-defined variable or function names.
 */
export const RESERVED_KEYWORDS: ReadonlySet<string> = new Set([
  'and',
  'or',
  'not',
  'is',
  'equals',
  'contains',
  'plus',
  'minus',
  'times',
  'modulo',
  'mod',
  'as',
  'to',
  'from',
  'by',
  'in',
  'of',
  'with',
  'then',
  'true',
  'false',
  'nothing',
  'if',
  'otherwise',
  'else',
  'end',
  'repeat',
  'for',
  'each',
  'return',
  'run',
  'call'
]);

/**
 * Explicit registry of all controlled-English phrase patterns supported in Lexora V0.1,
 * sorted longest-first for deterministic longest-prefix matching.
 */
export class PhraseRegistry {
  public readonly statementPhrases: readonly StatementPhrasePattern[];
  public readonly expressionPhrases: readonly ExpressionPhrasePattern[];
  public readonly unsupportedHints: readonly UnsupportedPhraseHint[];

  constructor() {
    const rawStatements: StatementPhrasePattern[] = [
      // Output
      { words: ['tell', 'me'], intent: 'OUTPUT', isBlockHeader: false, isBlockCloser: false, canonical: 'say' },
      { words: ['say'], intent: 'OUTPUT', isBlockHeader: false, isBlockCloser: false, canonical: 'say' },
      { words: ['show'], intent: 'OUTPUT', isBlockHeader: false, isBlockCloser: false, canonical: 'say' },
      { words: ['display'], intent: 'OUTPUT', isBlockHeader: false, isBlockCloser: false, canonical: 'say' },
      { words: ['print'], intent: 'OUTPUT', isBlockHeader: false, isBlockCloser: false, canonical: 'say' },

      // Function declarations (checked before general create/define variable phrases!)
      {
        words: ['create', 'a', 'function', 'called'],
        intent: 'FUNC_DECL',
        isBlockHeader: true,
        isBlockCloser: false,
        canonical: 'create a function called'
      },
      {
        words: ['create', 'function', 'called'],
        intent: 'FUNC_DECL',
        isBlockHeader: true,
        isBlockCloser: false,
        canonical: 'create a function called'
      },
      {
        words: ['define', 'a', 'function', 'called'],
        intent: 'FUNC_DECL',
        isBlockHeader: true,
        isBlockCloser: false,
        canonical: 'create a function called'
      },
      {
        words: ['define', 'function', 'called'],
        intent: 'FUNC_DECL',
        isBlockHeader: true,
        isBlockCloser: false,
        canonical: 'create a function called'
      },

      // Variables
      { words: ['remember'], intent: 'DECLARE_VAR', isBlockHeader: false, isBlockCloser: false, canonical: 'remember' },
      { words: ['create'], intent: 'DECLARE_VAR', isBlockHeader: false, isBlockCloser: false, canonical: 'remember' },
      { words: ['define'], intent: 'DECLARE_VAR', isBlockHeader: false, isBlockCloser: false, canonical: 'remember' },
      { words: ['let'], intent: 'DECLARE_VAR_LET', isBlockHeader: false, isBlockCloser: false, canonical: 'let' },

      { words: ['set'], intent: 'ASSIGN_VAR', isBlockHeader: false, isBlockCloser: false, canonical: 'set' },
      { words: ['change'], intent: 'ASSIGN_VAR', isBlockHeader: false, isBlockCloser: false, canonical: 'set' },
      { words: ['update'], intent: 'ASSIGN_VAR', isBlockHeader: false, isBlockCloser: false, canonical: 'set' },

      // In-place updates & list addition
      { words: ['add'], intent: 'ADD_TO', isBlockHeader: false, isBlockCloser: false, canonical: 'add' },
      { words: ['append'], intent: 'APPEND_TO', isBlockHeader: false, isBlockCloser: false, canonical: 'append' },
      { words: ['push'], intent: 'APPEND_TO', isBlockHeader: false, isBlockCloser: false, canonical: 'append' },
      { words: ['increase'], intent: 'INCREASE_BY', isBlockHeader: false, isBlockCloser: false, canonical: 'increase' },
      { words: ['subtract'], intent: 'SUBTRACT_FROM', isBlockHeader: false, isBlockCloser: false, canonical: 'subtract' },
      { words: ['decrease'], intent: 'DECREASE_BY', isBlockHeader: false, isBlockCloser: false, canonical: 'decrease' },
      { words: ['multiply'], intent: 'MULTIPLY_BY', isBlockHeader: false, isBlockCloser: false, canonical: 'multiply' },
      { words: ['divide'], intent: 'DIVIDE_BY', isBlockHeader: false, isBlockCloser: false, canonical: 'divide' },

      // Conditionals
      { words: ['otherwise', 'if'], intent: 'ELSE_IF', isBlockHeader: true, isBlockCloser: false, canonical: 'otherwise if' },
      { words: ['else', 'if'], intent: 'ELSE_IF', isBlockHeader: true, isBlockCloser: false, canonical: 'otherwise if' },
      { words: ['otherwise'], intent: 'ELSE', isBlockHeader: true, isBlockCloser: false, canonical: 'otherwise' },
      { words: ['else'], intent: 'ELSE', isBlockHeader: true, isBlockCloser: false, canonical: 'otherwise' },
      { words: ['if'], intent: 'IF_START', isBlockHeader: true, isBlockCloser: false, canonical: 'if' },
      { words: ['end', 'if'], intent: 'END_IF', isBlockHeader: false, isBlockCloser: true, canonical: 'end if' },

      // Loops
      { words: ['repeat'], intent: 'REPEAT_START', isBlockHeader: true, isBlockCloser: false, canonical: 'repeat' },
      { words: ['end', 'repeat'], intent: 'END_REPEAT', isBlockHeader: false, isBlockCloser: true, canonical: 'end repeat' },
      { words: ['for', 'each'], intent: 'FOR_EACH_START', isBlockHeader: true, isBlockCloser: false, canonical: 'for each' },
      { words: ['end', 'for', 'each'], intent: 'END_FOR', isBlockHeader: false, isBlockCloser: true, canonical: 'end for' },
      { words: ['end', 'for'], intent: 'END_FOR', isBlockHeader: false, isBlockCloser: true, canonical: 'end for' },

      // Function end, calls, return
      { words: ['end', 'function'], intent: 'END_FUNC', isBlockHeader: false, isBlockCloser: true, canonical: 'end function' },
      { words: ['run'], intent: 'CALL_STMT', isBlockHeader: false, isBlockCloser: false, canonical: 'run' },
      { words: ['call'], intent: 'CALL_STMT', isBlockHeader: false, isBlockCloser: false, canonical: 'run' },
      { words: ['give', 'back'], intent: 'RETURN', isBlockHeader: false, isBlockCloser: false, canonical: 'return' },
      { words: ['return'], intent: 'RETURN', isBlockHeader: false, isBlockCloser: false, canonical: 'return' }
    ];

    const rawExpressions: ExpressionPhrasePattern[] = [
      // Comparisons (longest first)
      { words: ['is', 'greater', 'than', 'or', 'equal', 'to'], kind: 'OP_GTE', canonical: '>=' },
      { words: ['is', 'less', 'than', 'or', 'equal', 'to'], kind: 'OP_LTE', canonical: '<=' },
      { words: ['is', 'not', 'equal', 'to'], kind: 'OP_NEQ', canonical: '!=' },
      { words: ['does', 'not', 'equal'], kind: 'OP_NEQ', canonical: '!=' },
      { words: ['is', 'greater', 'than'], kind: 'OP_GT', canonical: '>' },
      { words: ['is', 'more', 'than'], kind: 'OP_GT', canonical: '>' },
      { words: ['is', 'less', 'than'], kind: 'OP_LT', canonical: '<' },
      { words: ['is', 'fewer', 'than'], kind: 'OP_LT', canonical: '<' },
      { words: ['is', 'at', 'least'], kind: 'OP_GTE', canonical: '>=' },
      { words: ['is', 'at', 'most'], kind: 'OP_LTE', canonical: '<=' },
      { words: ['is', 'equal', 'to'], kind: 'OP_EQ', canonical: '==' },
      { words: ['is', 'not'], kind: 'OP_NEQ', canonical: '!=' },
      { words: ['equals'], kind: 'OP_EQ', canonical: '==' },
      { words: ['is'], kind: 'OP_EQ', canonical: '==' },
      { words: ['contains'], kind: 'OP_CONTAINS', canonical: 'contains' },

      // Arithmetic & concatenation
      { words: ['multiplied', 'by'], kind: 'OP_MUL', canonical: '*' },
      { words: ['divided', 'by'], kind: 'OP_DIV', canonical: '/' },
      { words: ['concatenated', 'with'], kind: 'OP_CONCAT', canonical: 'joined with' },
      { words: ['combined', 'with'], kind: 'OP_CONCAT', canonical: 'joined with' },
      { words: ['joined', 'with'], kind: 'OP_CONCAT', canonical: 'joined with' },
      { words: ['plus'], kind: 'OP_PLUS', canonical: '+' },
      { words: ['minus'], kind: 'OP_MINUS', canonical: '-' },
      { words: ['times'], kind: 'OP_MUL', canonical: '*' },
      { words: ['modulo'], kind: 'OP_MOD', canonical: '%' },
      { words: ['mod'], kind: 'OP_MOD', canonical: '%' },

      // Logical
      { words: ['and'], kind: 'OP_AND', canonical: 'and' },
      { words: ['or'], kind: 'OP_OR', canonical: 'or' },
      { words: ['not'], kind: 'OP_NOT', canonical: 'not' },

      // Literals
      { words: ['true'], kind: 'BOOL_TRUE', canonical: 'true' },
      { words: ['false'], kind: 'BOOL_FALSE', canonical: 'false' },
      { words: ['nothing'], kind: 'NOTHING', canonical: 'nothing' },

      // Lists & Length
      { words: ['an', 'empty', 'list'], kind: 'EMPTY_LIST', canonical: 'an empty list' },
      { words: ['a', 'new', 'list'], kind: 'EMPTY_LIST', canonical: 'an empty list' },
      { words: ['empty', 'list'], kind: 'EMPTY_LIST', canonical: 'an empty list' },
      { words: ['a', 'list', 'of'], kind: 'LIST_OF', canonical: 'a list of' },
      { words: ['list', 'of'], kind: 'LIST_OF', canonical: 'a list of' },

      { words: ['the', 'first', 'item', 'of'], kind: 'FIRST_ITEM', canonical: 'the first item of' },
      { words: ['the', 'first', 'item', 'in'], kind: 'FIRST_ITEM', canonical: 'the first item of' },
      { words: ['first', 'item', 'of'], kind: 'FIRST_ITEM', canonical: 'the first item of' },
      { words: ['first', 'item', 'in'], kind: 'FIRST_ITEM', canonical: 'the first item of' },

      { words: ['the', 'last', 'item', 'of'], kind: 'LAST_ITEM', canonical: 'the last item of' },
      { words: ['the', 'last', 'item', 'in'], kind: 'LAST_ITEM', canonical: 'the last item of' },
      { words: ['last', 'item', 'of'], kind: 'LAST_ITEM', canonical: 'the last item of' },
      { words: ['last', 'item', 'in'], kind: 'LAST_ITEM', canonical: 'the last item of' },

      { words: ['the', 'number', 'of', 'items', 'in'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['number', 'of', 'items', 'in'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['the', 'length', 'of'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['length', 'of'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['the', 'size', 'of'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['size', 'of'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['the', 'count', 'of'], kind: 'LENGTH_OF', canonical: 'the length of' },
      { words: ['count', 'of'], kind: 'LENGTH_OF', canonical: 'the length of' },

      // Function call expressions
      { words: ['the', 'result', 'of', 'running'], kind: 'CALL_EXPR', canonical: 'run' },
      { words: ['the', 'result', 'of', 'calling'], kind: 'CALL_EXPR', canonical: 'run' },
      { words: ['run'], kind: 'CALL_EXPR', canonical: 'run' },
      { words: ['call'], kind: 'CALL_EXPR', canonical: 'run' },

      // Type casts
      { words: ['as', 'an', 'integer'], kind: 'AS_INTEGER', canonical: 'as integer' },
      { words: ['as', 'integer'], kind: 'AS_INTEGER', canonical: 'as integer' },
      { words: ['as', 'a', 'decimal'], kind: 'AS_DECIMAL', canonical: 'as decimal' },
      { words: ['as', 'decimal'], kind: 'AS_DECIMAL', canonical: 'as decimal' },
      { words: ['as', 'text'], kind: 'AS_TEXT', canonical: 'as text' }
    ];

    this.statementPhrases = [...rawStatements].sort(
      (a, b) => b.words.length - a.words.length
    );
    this.expressionPhrases = [...rawExpressions].sort(
      (a, b) => b.words.length - a.words.length
    );

    this.unsupportedHints = [
      {
        words: ['while'],
        message: "'While' loops are not supported in Lexora V0.1.",
        suggestion: "Use 'Repeat <N> times' or 'For each <item> in <list>' in V0.1 ('While' is planned for V0.2)."
      },
      {
        words: ['until'],
        message: "'Until' loops are not supported in Lexora V0.1.",
        suggestion: "Use 'Repeat <N> times' or 'For each <item> in <list>' in V0.1."
      },
      {
        words: ['break'],
        message: "'break' is not supported in Lexora V0.1.",
        suggestion: "Loop exit statements are planned for V0.2; use an 'If' condition to guard remaining work."
      },
      {
        words: ['continue'],
        message: "'continue' is not supported in Lexora V0.1.",
        suggestion: "Loop skip statements are planned for V0.2; use an 'If' condition inside the loop."
      },
      {
        words: ['try'],
        message: "'Try' error handling blocks are not supported in Lexora V0.1.",
        suggestion: "'Try' blocks are planned for V0.3."
      },
      {
        words: ['import'],
        message: "'import' is not supported in Lexora V0.1.",
        suggestion: 'Multi-file modules are planned for V0.3.'
      },
      {
        words: ['use'],
        message: "'Use' module imports are not supported in Lexora V0.1.",
        suggestion: 'Multi-file modules are planned for V0.3.'
      },
      {
        words: ['var'],
        message: "'var' is not a Lexora keyword.",
        suggestion: "Declare variables with 'Remember <name> as <value>'."
      },
      {
        words: ['const'],
        message: "'const' is not a Lexora keyword.",
        suggestion: "Declare variables with 'Remember <name> as <value>'."
      },
      {
        words: ['function'],
        message: "Functions in Lexora start with 'Create a function called <name>'.",
        suggestion: "Write 'Create a function called greet that accepts name'."
      },
      {
        words: ['def'],
        message: "'def' is not a Lexora keyword.",
        suggestion: "Define functions with 'Create a function called <name>'."
      },
      {
        words: ['for'],
        message: "Incomplete or unsupported 'For' loop phrasing.",
        suggestion: "Write 'For each <item> in <list>'."
      },
      {
        words: ['create', 'a', 'function'],
        message: "Missing 'called <name>' in function declaration.",
        suggestion: "Write 'Create a function called <name>' or 'Create a function called <name> that accepts <param>'."
      },
      {
        words: ['create', 'function'],
        message: "Missing 'called <name>' in function declaration.",
        suggestion: "Write 'Create a function called <name>'."
      },
      {
        words: ['define', 'a', 'function'],
        message: "Missing 'called <name>' in function declaration.",
        suggestion: "Write 'Define a function called <name>'."
      },
      {
        words: ['define', 'function'],
        message: "Missing 'called <name>' in function declaration.",
        suggestion: "Write 'Define function called <name>'."
      },
      {
        words: ['end'],
        message: "Incomplete 'End' statement.",
        suggestion: "Specify which block to close: 'End if', 'End repeat', 'End for', or 'End function'."
      }
    ].sort((a, b) => b.words.length - a.words.length);
  }
}

export const DEFAULT_PHRASE_REGISTRY = new PhraseRegistry();
