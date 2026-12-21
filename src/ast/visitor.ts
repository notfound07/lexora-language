import type { Expression, Program, Statement } from './nodes.js';

/**
 * Counts total statement nodes across a Program AST (including nested blocks).
 */
export function countStatements(program: Program): number {
  let count = 0;
  const visitList = (stmts: readonly Statement[]) => {
    for (const stmt of stmts) {
      count += 1;
      switch (stmt.kind) {
        case 'IfStatement':
          for (const branch of stmt.branches) {
            visitList(branch.body);
          }
          if (stmt.elseBranch) {
            visitList(stmt.elseBranch);
          }
          break;
        case 'RepeatStatement':
        case 'ForEachStatement':
        case 'WhileStatement':
        case 'UntilStatement':
        case 'FunctionDeclaration':
          visitList(stmt.body);
          break;
        default:
          break;
      }
    }
  };
  visitList(program.statements);
  return count;
}

/**
 * Recursively collects all direct and nested child expressions of an expression.
 */
export function walkExpression(expr: Expression, visitor: (node: Expression) => void): void {
  visitor(expr);
  switch (expr.kind) {
    case 'Lambda': walkExpression(expr.result, visitor); break;
    case 'UnquotedValueExpr':
      walkExpression(expr.resolved ?? expr.expression, visitor);
      break;
    case 'ListLiteral':
      for (const el of expr.elements) {
        walkExpression(el, visitor);
      }
      break;
    case 'DictionaryLiteral':
      for (const entry of expr.entries) {
        walkExpression(entry.value, visitor);
      }
      break;
    case 'UnaryExpr':
      walkExpression(expr.operand, visitor);
      break;
    case 'BinaryExpr':
      walkExpression(expr.left, visitor);
      walkExpression(expr.right, visitor);
      break;
    case 'CastExpr':
      walkExpression(expr.expression, visitor);
      break;
    case 'ListAccessExpr':
      walkExpression(expr.list, visitor);
      if (expr.index) {
        walkExpression(expr.index, visitor);
      }
      break;
    case 'LengthExpr':
    case 'KeysExpr':
      walkExpression(expr.target, visitor);
      break;
    case 'CallExpr':
      for (const arg of expr.args) {
        walkExpression(arg.value, visitor);
      }
      break;
    case 'InterpolatedStringExpr':
      for (const part of expr.parts) {
        if (part.kind === 'expr') {
          walkExpression(part.expression, visitor);
        }
      }
      break;
    default:
      break;
  }
}
