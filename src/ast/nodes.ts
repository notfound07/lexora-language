import type { SourceSpan } from '../core/types.js';

export type BinaryOperator =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | 'concat'
  | '=='
  | '!='
  | '>'
  | '<'
  | '>='
  | '<='
  | 'contains'
  | 'has_key'
  | 'and'
  | 'or';

export type CastTargetType = 'text' | 'integer' | 'decimal';

export interface Program {
  readonly kind: 'Program';
  readonly filePath: string;
  readonly statements: readonly Statement[];
  readonly span: SourceSpan;
}

export type Statement =
  | OutputStatement
  | VarDeclarationStatement
  | VarAssignmentStatement
  | ShortBindingStatement
  | PropertyAssignmentStatement
  | AddToStatement
  | CompoundMathStatement
  | IfStatement
  | RepeatStatement
  | ForEachStatement
  | WhileStatement
  | UntilStatement
  | BreakStatement
  | ContinueStatement
  | FunctionDeclaration
  | ImportStatement
  | CallStatement
  | ReturnStatement;

export interface PossessiveSegment {
  readonly name: string;
  readonly span: SourceSpan;
}

export interface OutputStatement {
  readonly kind: 'OutputStatement';
  readonly expression: Expression;
  readonly span: SourceSpan;
}

export interface VarDeclarationStatement {
  readonly kind: 'VarDeclarationStatement';
  readonly name: string;
  readonly nameSpan: SourceSpan;
  readonly constant?: boolean;
  readonly initializer: Expression;
  readonly span: SourceSpan;
  readonly possessiveSegments?: readonly PossessiveSegment[] | undefined;
}

export interface VarAssignmentStatement {
  readonly kind: 'VarAssignmentStatement';
  readonly name: string;
  readonly nameSpan: SourceSpan;
  readonly value: Expression;
  readonly span: SourceSpan;
}

export interface ShortBindingStatement {
  readonly kind: 'ShortBindingStatement';
  readonly name: string;
  readonly nameSpan: SourceSpan;
  readonly value: Expression;
  readonly span: SourceSpan;
  // Bind once during analysis so later declarations cannot change a function's meaning.
  resolved?: VarDeclarationStatement | VarAssignmentStatement;
}

export interface PropertyAssignmentStatement {
  readonly kind: 'PropertyAssignmentStatement';
  readonly segments: readonly PossessiveSegment[];
  readonly value: Expression;
  readonly span: SourceSpan;
}

export interface AddToStatement {
  readonly kind: 'AddToStatement';
  readonly target: string;
  readonly targetSpan: SourceSpan;
  readonly value: Expression;
  readonly mode: 'add_or_append' | 'append_only';
  readonly span: SourceSpan;
}

export interface CompoundMathStatement {
  readonly kind: 'CompoundMathStatement';
  readonly operator: '+' | '-' | '*' | '/';
  readonly target: string;
  readonly targetSpan: SourceSpan;
  readonly operand: Expression;
  readonly span: SourceSpan;
}

export interface IfBranch {
  readonly condition: Expression;
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface IfStatement {
  readonly kind: 'IfStatement';
  readonly subject?: Expression;
  readonly branches: readonly IfBranch[];
  readonly elseBranch: readonly Statement[] | undefined;
  readonly span: SourceSpan;
}

export interface RepeatStatement {
  readonly kind: 'RepeatStatement';
  readonly count: Expression;
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface ForEachStatement {
  readonly kind: 'ForEachStatement';
  readonly itemName: string;
  readonly itemSpan: SourceSpan;
  readonly iterable: Expression;
  readonly range?: { readonly end: Expression; readonly step?: Expression };
  readonly reverse?: boolean;
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface WhileStatement {
  readonly kind: 'WhileStatement';
  readonly condition: Expression;
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface UntilStatement {
  readonly kind: 'UntilStatement';
  readonly condition: Expression;
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface BreakStatement {
  readonly kind: 'BreakStatement';
  readonly span: SourceSpan;
}

export interface ContinueStatement {
  readonly kind: 'ContinueStatement';
  readonly span: SourceSpan;
}

export interface FunctionParameter {
  readonly rest?: boolean;
  readonly name: string;
  readonly span: SourceSpan;
  readonly defaultValue?: Expression | undefined;
}

export interface CallArgument {
  readonly name?: string | undefined;
  readonly nameSpan?: SourceSpan | undefined;
  readonly value: Expression;
  readonly span: SourceSpan;
}

export interface FunctionDeclaration {
  readonly kind: 'FunctionDeclaration';
  readonly name: string;
  readonly nameSpan: SourceSpan;
  readonly params: readonly FunctionParameter[];
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface ImportStatement {
  readonly kind: 'ImportStatement';
  readonly alias: string;
  readonly aliasSpan: SourceSpan;
  readonly modulePath: string;
  readonly pathSpan: SourceSpan;
  readonly span: SourceSpan;
}

export interface CallStatement {
  readonly kind: 'CallStatement';
  readonly moduleAlias?: string | undefined;
  readonly moduleSpan?: SourceSpan | undefined;
  readonly callee: string;
  readonly calleeSpan: SourceSpan;
  readonly memberSpan?: SourceSpan | undefined;
  readonly args: readonly CallArgument[];
  readonly span: SourceSpan;
}

export interface ReturnStatement {
  readonly kind: 'ReturnStatement';
  readonly value: Expression | undefined;
  readonly span: SourceSpan;
}

export type Expression =
  | { readonly kind: 'FunctionRef'; readonly name: string; readonly span: SourceSpan }
  | { readonly kind: 'Lambda'; readonly params: readonly FunctionParameter[]; readonly result: Expression; readonly span: SourceSpan }
  | StringLiteral
  | InterpolatedStringExpr
  | IntegerLiteral
  | DecimalLiteral
  | BooleanLiteral
  | NothingLiteral
  | ListLiteral
  | DictionaryLiteral
  | UnquotedValueExpr
  | IdentifierExpr
  | PropertyAccessExpr
  | UnaryExpr
  | BinaryExpr
  | CastExpr
  | ListAccessExpr
  | LengthExpr
  | KeysExpr
  | CallExpr;

export interface StringLiteral {
  readonly kind: 'StringLiteral';
  readonly value: string;
  readonly span: SourceSpan;
}

export type InterpolationAstPart =
  | {
      readonly kind: 'text';
      readonly value: string;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'expr';
      readonly expression: Expression;
      readonly span: SourceSpan;
    };

export interface InterpolatedStringExpr {
  readonly kind: 'InterpolatedStringExpr';
  readonly parts: readonly InterpolationAstPart[];
  readonly span: SourceSpan;
}

export interface IntegerLiteral {
  readonly kind: 'IntegerLiteral';
  readonly value: number;
  readonly span: SourceSpan;
}

export interface DecimalLiteral {
  readonly kind: 'DecimalLiteral';
  readonly value: number;
  readonly span: SourceSpan;
}

export interface BooleanLiteral {
  readonly kind: 'BooleanLiteral';
  readonly value: boolean;
  readonly span: SourceSpan;
}

export interface NothingLiteral {
  readonly kind: 'NothingLiteral';
  readonly span: SourceSpan;
}

export interface ListLiteral {
  readonly kind: 'ListLiteral';
  readonly elements: readonly Expression[];
  readonly span: SourceSpan;
}

export interface DictionaryEntry {
  readonly key: string;
  readonly keySpan: SourceSpan;
  readonly value: Expression;
  readonly span: SourceSpan;
}

export interface DictionaryLiteral {
  readonly kind: 'DictionaryLiteral';
  readonly entries: readonly DictionaryEntry[];
  readonly span: SourceSpan;
}

export interface IdentifierExpr {
  readonly kind: 'IdentifierExpr';
  readonly name: string;
  readonly span: SourceSpan;
}

/** A complete unquoted value, resolved in its original lexical scope. */
export interface UnquotedValueExpr {
  readonly kind: 'UnquotedValueExpr';
  readonly leadingName: string;
  readonly text: string;
  readonly expression: IdentifierExpr | BinaryExpr;
  readonly span: SourceSpan;
  resolved?: IdentifierExpr | BinaryExpr | StringLiteral;
}

export interface PropertyAccessExpr {
  readonly kind: 'PropertyAccessExpr';
  readonly segments: readonly PossessiveSegment[];
  readonly span: SourceSpan;
}

export interface UnaryExpr {
  readonly kind: 'UnaryExpr';
  readonly operator: '-' | 'not';
  readonly operand: Expression;
  readonly span: SourceSpan;
}

export interface BinaryExpr {
  readonly kind: 'BinaryExpr';
  readonly operator: BinaryOperator;
  readonly left: Expression;
  readonly right: Expression;
  readonly span: SourceSpan;
}

export interface CastExpr {
  readonly kind: 'CastExpr';
  readonly expression: Expression;
  readonly targetType: CastTargetType;
  readonly span: SourceSpan;
}

export interface ListAccessExpr {
  readonly kind: 'ListAccessExpr';
  readonly list: Expression;
  readonly mode: 'index' | 'first' | 'last';
  readonly index: Expression | undefined;
  readonly span: SourceSpan;
}

export interface LengthExpr {
  readonly kind: 'LengthExpr';
  readonly target: Expression;
  readonly span: SourceSpan;
}

export interface KeysExpr {
  readonly kind: 'KeysExpr';
  readonly target: Expression;
  readonly span: SourceSpan;
}

export interface CallExpr {
  readonly kind: 'CallExpr';
  readonly moduleAlias?: string | undefined;
  readonly moduleSpan?: SourceSpan | undefined;
  readonly callee: string;
  readonly calleeSpan: SourceSpan;
  readonly memberSpan?: SourceSpan | undefined;
  readonly args: readonly CallArgument[];
  readonly span: SourceSpan;
}
