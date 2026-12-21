import type { ParameterSpec } from '../core/argument-binder.js';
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
  | { readonly kind: 'dictionary' }
  | { readonly kind: 'unknown' };

export const TYPE_INTEGER: LexoraType = { kind: 'integer' };
export const TYPE_DECIMAL: LexoraType = { kind: 'decimal' };
export const TYPE_NUMBER: LexoraType = { kind: 'number' };
export const TYPE_STRING: LexoraType = { kind: 'string' };
export const TYPE_BOOLEAN: LexoraType = { kind: 'boolean' };
export const TYPE_NOTHING: LexoraType = { kind: 'nothing' };
export const TYPE_DICTIONARY: LexoraType = { kind: 'dictionary' };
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
    case 'dictionary':
      return 'dictionary';
    case 'unknown':
      return 'any';
  }
}

export interface VariableSymbol {
  readonly kind: 'variable';
  readonly constant?: boolean;
  readonly name: string;
  type: LexoraType;
  readonly span: SourceSpan;
}

export interface FunctionSymbol {
  readonly kind: 'function';
  readonly name: string;
  readonly params: readonly string[];
  readonly paramSpecs?: readonly ParameterSpec[];
  returnType: LexoraType;
  readonly span: SourceSpan | undefined;
  readonly isBuiltin: boolean;
}

export interface ModuleFunctionExportSymbol {
  readonly kind: 'function';
  readonly name: string;
  readonly params: readonly string[];
  readonly paramSpecs: readonly ParameterSpec[];
  readonly returnType: LexoraType;
  readonly span: SourceSpan | undefined;
}

export interface ModuleSymbol {
  readonly kind: 'module';
  readonly alias: string;
  readonly span: SourceSpan;
  readonly exportedFunctions: ReadonlyMap<string, ModuleFunctionExportSymbol>;
  readonly privateVariableNames: ReadonlySet<string>;
  readonly privateFunctionNames: ReadonlySet<string>;
  readonly privateImportAliases: ReadonlySet<string>;
}

export type ScopeKind = 'global' | 'function' | 'block';

export class Scope {
  public readonly variables = new Map<string, VariableSymbol>();
  public readonly functions = new Map<string, FunctionSymbol>();
  public readonly modules = new Map<string, ModuleSymbol>();

  constructor(
    public readonly kind: ScopeKind,
    public readonly parent: Scope | undefined = undefined
  ) {}

  public defineVariable(symbol: VariableSymbol): void {
    if (this.resolveModule(symbol.name)) {
      throw new LexoraSemanticError(
        'LEX-SEM-011',
        `Variable '${symbol.name}' conflicts with imported module alias '${symbol.name}'.`,
        symbol.span,
        `Choose a different variable name or change the import alias for '${symbol.name}'.`
      );
    }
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

  public resolveVariableWithDistance(
    name: string
  ): { symbol: VariableSymbol; distance: number } | undefined {
    const found = this.variables.get(name);
    if (found) return { symbol: found, distance: 0 };
    const parentRes = this.parent?.resolveVariableWithDistance(name);
    return parentRes ? { symbol: parentRes.symbol, distance: parentRes.distance + 1 } : undefined;
  }

  public defineFunction(symbol: FunctionSymbol): void {
    if (this.resolveModule(symbol.name)) {
      throw new LexoraSemanticError(
        'LEX-SEM-011',
        `Function '${symbol.name}' conflicts with imported module alias '${symbol.name}'.`,
        symbol.span,
        `Choose a different function name or change the import alias for '${symbol.name}'.`
      );
    }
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

  public defineModule(symbol: ModuleSymbol): void {
    if (this.modules.has(symbol.alias)) {
      throw new LexoraSemanticError(
        'LEX-SEM-011',
        `Duplicate module import alias '${symbol.alias}' in the same module.`,
        symbol.span,
        `Use a unique alias for each 'Import <alias> from "..."' statement.`
      );
    }
    if (this.variables.has(symbol.alias) || this.functions.has(symbol.alias)) {
      throw new LexoraSemanticError(
        'LEX-SEM-011',
        `Module alias '${symbol.alias}' conflicts with an existing identifier in this scope.`,
        symbol.span,
        `Choose a different alias for this imported module.`
      );
    }
    this.modules.set(symbol.alias, symbol);
  }

  public resolveModule(alias: string): ModuleSymbol | undefined {
    const found = this.modules.get(alias);
    if (found) return found;
    return this.parent?.resolveModule(alias);
  }
}

/**
 * Manages the compile-time lexical scope stack during semantic analysis.
 */
export class ScopeManager {
  public readonly globalScope: Scope;
  private currentScope: Scope;
  private functionDepth = 0;
  private readonly loopDepthStack: number[] = [0];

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

  public get isInsideLoop(): boolean {
    return (this.loopDepthStack[this.loopDepthStack.length - 1] ?? 0) > 0;
  }

  public enterLoop(): void {
    const idx = this.loopDepthStack.length - 1;
    this.loopDepthStack[idx] = (this.loopDepthStack[idx] ?? 0) + 1;
  }

  public exitLoop(): void {
    const idx = this.loopDepthStack.length - 1;
    const current = this.loopDepthStack[idx] ?? 0;
    if (current <= 0) {
      throw new Error('Cannot exit loop when not inside a loop.');
    }
    this.loopDepthStack[idx] = current - 1;
  }

  public pushScope(kind: Exclude<ScopeKind, 'global'>): Scope {
    const child = new Scope(kind, this.currentScope);
    this.currentScope = child;
    if (kind === 'function') {
      this.functionDepth += 1;
      // Each function starts with an independent loop-control boundary
      this.loopDepthStack.push(0);
    }
    return child;
  }

  public popScope(): void {
    if (!this.currentScope.parent) {
      throw new Error('Cannot pop global scope.');
    }
    if (this.currentScope.kind === 'function') {
      this.functionDepth -= 1;
      this.loopDepthStack.pop();
    }
    this.currentScope = this.currentScope.parent;
  }
}
