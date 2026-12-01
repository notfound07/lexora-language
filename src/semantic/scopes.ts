import { LexoraSemanticError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';

export type LexoraType =
  | { readonly kind: 'integer' }
  | { readonly kind: 'decimal' }
  | { readonly kind: 'number' }
  | { readonly kind: 'string' }
  | { readonly kind: 'boolean' }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'list'; readonly elementType: LexoraType }
  | { readonly kind: 'unknown' };

export const TYPE_INTEGER: LexoraType = { kind: 'integer' };
export const TYPE_DECIMAL: LexoraType = { kind: 'decimal' };
export const TYPE_NUMBER: LexoraType = { kind: 'number' };
export const TYPE_STRING: LexoraType = { kind: 'string' };
export const TYPE_BOOLEAN: LexoraType = { kind: 'boolean' };
export const TYPE_NOTHING: LexoraType = { kind: 'nothing' };
export const TYPE_UNKNOWN: LexoraType = { kind: 'unknown' };

export function makeListType(elementType: LexoraType = TYPE_UNKNOWN): LexoraType {
  return { kind: 'list', elementType };
}

export function formatType(t: LexoraType): string {
  switch (t.kind) {
    case 'integer':
      return 'integer';
    case 'decimal':
      return 'decimal';
    case 'number':
      return 'number';
    case 'string':
      return 'text';
    case 'boolean':
      return 'boolean';
    case 'nothing':
      return 'nothing';
    case 'list':
      return t.elementType.kind === 'unknown' ? 'list' : `list of ${formatType(t.elementType)}`;
    case 'unknown':
      return 'any';
  }
}

export interface VariableSymbol {
  readonly kind: 'variable';
  readonly name: string;
  type: LexoraType;
  readonly span: SourceSpan;
}

export interface FunctionSymbol {
  readonly kind: 'function';
  readonly name: string;
  readonly params: readonly string[];
  returnType: LexoraType;
  readonly span: SourceSpan | undefined;
  readonly isBuiltin: boolean;
}

export type ScopeKind = 'global' | 'function' | 'block';

export class Scope {
  public readonly variables = new Map<string, VariableSymbol>();
  public readonly functions = new Map<string, FunctionSymbol>();

  constructor(
    public readonly kind: ScopeKind,
    public readonly parent: Scope | undefined = undefined
  ) {}

  public defineVariable(symbol: VariableSymbol): void {
    if (this.variables.has(symbol.name)) {
      throw new LexoraSemanticError(
        'LEX-SEM-002',
        `Variable '${symbol.name}' is already declared in this scope.`,
        symbol.span,
        `Use 'Set ${symbol.name} to ...' to update its value instead of 'Remember'.`
      );
    }
    this.variables.set(symbol.name, symbol);
  }

  public resolveVariable(name: string): VariableSymbol | undefined {
    const found = this.variables.get(name);
    if (found) return found;
    return this.parent?.resolveVariable(name);
  }

  public defineFunction(symbol: FunctionSymbol): void {
    if (this.functions.has(symbol.name)) {
      throw new LexoraSemanticError(
        'LEX-SEM-004',
        `Function '${symbol.name}' is already defined in this scope.`,
        symbol.span,
        `Choose a different name for this function.`
      );
    }
    this.functions.set(symbol.name, symbol);
  }

  public resolveFunction(name: string): FunctionSymbol | undefined {
    const found = this.functions.get(name);
    if (found) return found;
    return this.parent?.resolveFunction(name);
  }
}

/**
 * Manages the compile-time lexical scope stack during semantic analysis.
 */
export class ScopeManager {
  public readonly globalScope: Scope;
  private currentScope: Scope;
  private functionDepth = 0;

  constructor() {
    this.globalScope = new Scope('global');
    this.currentScope = this.globalScope;
  }

  public get current(): Scope {
    return this.currentScope;
  }

  public get isInsideFunction(): boolean {
    return this.functionDepth > 0;
  }

  public pushScope(kind: Exclude<ScopeKind, 'global'>): Scope {
    const child = new Scope(kind, this.currentScope);
    this.currentScope = child;
    if (kind === 'function') {
      this.functionDepth += 1;
    }
    return child;
  }

  public popScope(): void {
    if (!this.currentScope.parent) {
      throw new Error('Cannot pop global scope.');
    }
    if (this.currentScope.kind === 'function') {
      this.functionDepth -= 1;
    }
    this.currentScope = this.currentScope.parent;
  }
}
