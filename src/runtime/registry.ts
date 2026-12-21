import type { SourceSpan } from '../core/types.js';
import type { BuiltinSignature } from '../semantic/analyzer.js';
import type { LexoraType } from '../semantic/scopes.js';
import type { RuntimeValue } from './values.js';

export type Callback = (fn: RuntimeValue, values: readonly RuntimeValue[]) => RuntimeValue;
export type OperationExecutor = (
  args: readonly RuntimeValue[],
  span: SourceSpan,
  invoke?: Callback
) => RuntimeValue;

export interface RegisteredOperation {
  readonly name: string;
  readonly params: readonly string[];
  readonly returnType: LexoraType;
  readonly description: string;
  readonly execute: OperationExecutor;
}

/**
 * Explicit registry of all built-in runtime operations permitted in Lexora.
 * No unregistered JavaScript functions or dynamic host APIs can be invoked.
 */
export class OperationRegistry {
  private readonly operations = new Map<string, RegisteredOperation>();

  public register(op: RegisteredOperation): void {
    if (this.operations.has(op.name)) {
      throw new Error(`Duplicate runtime operation registration: '${op.name}'.`);
    }
    this.operations.set(op.name, op);
  }

  public has(name: string): boolean {
    return this.operations.has(name);
  }

  public get(name: string): RegisteredOperation | undefined {
    return this.operations.get(name);
  }

  public listSignatures(): BuiltinSignature[] {
    return Array.from(this.operations.values()).map((op) => ({
      name: op.name,
      params: op.params,
      returnType: op.returnType
    }));
  }

  public listAll(): readonly RegisteredOperation[] {
    return Array.from(this.operations.values());
  }
}
