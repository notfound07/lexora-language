import type {
  UnquotedValueExpr,
  ShortBindingStatement,
  StringLiteral,
  VarAssignmentStatement,
  VarDeclarationStatement
} from '../ast/nodes.js';

interface BindingScope {
  resolveVariableWithDistance(name: string): object | undefined;
  resolveModule(name: string): object | undefined;
}

export function resolveUnquotedValue(
  expr: UnquotedValueExpr,
  scope: BindingScope
): UnquotedValueExpr['expression'] | StringLiteral {
  const { leadingName, expression, text, span } = expr;
  // Module namespaces must still go through identifier checks.
  return scope.resolveVariableWithDistance(leadingName) || scope.resolveModule(leadingName)
    ? expression
    : { kind: 'StringLiteral', value: text, span };
}

/** Lower a short binding to the same operations used by Remember and Set. */
export function resolveShortBinding(
  stmt: ShortBindingStatement,
  scope: BindingScope
): VarDeclarationStatement | VarAssignmentStatement {
  const { name, nameSpan, value, span } = stmt;
  return scope.resolveVariableWithDistance(name)
    ? { kind: 'VarAssignmentStatement', name, nameSpan, value, span }
    : { kind: 'VarDeclarationStatement', name, nameSpan, initializer: value, span };
}
