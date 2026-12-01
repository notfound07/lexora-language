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
  | AddToStatement
  | CompoundMathStatement
  | IfStatement
  | RepeatStatement
  | ForEachStatement
  | FunctionDeclaration
  | CallStatement
  | ReturnStatement;

export interface OutputStatement {
  readonly kind: 'OutputStatement';
  readonly expression: Expression;
  readonly span: SourceSpan;
}

export interface VarDeclarationStatement {
  readonly kind: 'VarDeclarationStatement';
  readonly name: string;
  readonly nameSpan: SourceSpan;
  readonly initializer: Expression;
  readonly span: SourceSpan;
}

export interface VarAssignmentStatement {
  readonly kind: 'VarAssignmentStatement';
  readonly name: string;
  readonly nameSpan: SourceSpan;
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
  readonly body: readonly Statement[];
  readonly span: SourceSpan;
}

export interface FunctionParameter {
  readonly name: string;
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

export interface CallStatement {
  readonly kind: 'CallStatement';
  readonly callee: string;
  readonly calleeSpan: SourceSpan;
  readonly args: readonly Expression[];
  readonly span: SourceSpan;
}

export interface ReturnStatement {
  readonly kind: 'ReturnStatement';
  readonly value: Expression | undefined;
  readonly span: SourceSpan;
}

export type Expression =
  | StringLiteral
  | IntegerLiteral
  | DecimalLiteral
  | BooleanLiteral
  | NothingLiteral
  | ListLiteral
  | IdentifierExpr
  | UnaryExpr
  | BinaryExpr
  | CastExpr
  | ListAccessExpr
  | LengthExpr
  | CallExpr;

export interface StringLiteral {
  readonly kind: 'StringLiteral';
  readonly value: string;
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

export interface IdentifierExpr {
  readonly kind: 'IdentifierExpr';
  readonly name: string;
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

export interface CallExpr {
  readonly kind: 'CallExpr';
  readonly callee: string;
  readonly calleeSpan: SourceSpan;
  readonly args: readonly Expression[];
  readonly span: SourceSpan;
}
