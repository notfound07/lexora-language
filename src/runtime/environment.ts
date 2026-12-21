import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import {
  cloneValue,
  type RuntimeModuleNamespace,
  type RuntimeValue,
  type UserFunctionValue
} from './values.js';

/**
 * Lexical runtime environment frame holding variable, user-function, and module bindings.
 */
export class Environment {
  private readonly variables = new Map<string, RuntimeValue>();
  private readonly functions = new Map<string, UserFunctionValue>();
  private readonly modules = new Map<string, RuntimeModuleNamespace>();

  constructor(public readonly parent: Environment | undefined = undefined) {}

  public createChild(): Environment {
    return new Environment(this);
  }

  private readonly constants = new Set<string>();

  public assertWritable(name: string, span: SourceSpan): void {
    if (this.constants.has(name)) {
      throw new LexoraRuntimeError('LEX-RUN-008', "Cannot change constant '" + name + "'.", span);
    }
    if (!this.variables.has(name)) this.parent?.assertWritable(name, span);
  }

  public defineVariable(name: string, value: RuntimeValue, constant = false): void {
    if (constant) this.constants.add(name);
    this.variables.set(name, cloneValue(value));
  }

  public getVariable(name: string, span: SourceSpan): RuntimeValue {
    const resolved = this.resolveVariableWithDistance(name);
    if (resolved !== undefined) {
      return resolved.value;
    }
    throw new LexoraRuntimeError(
      'LEX-RUN-008',
      `Variable '${name}' is not defined at runtime.`,
      span,
      `Declare '${name}' with 'Remember ${name} as ...'.`
    );
  }

  public resolveVariableWithDistance(
    name: string
  ): { value: RuntimeValue; distance: number } | undefined {
    const direct = this.variables.get(name);
    if (direct !== undefined) {
      return { value: direct, distance: 0 };
    }
    if (this.parent) {
      const found = this.parent.resolveVariableWithDistance(name);
      if (found) {
        return { value: found.value, distance: found.distance + 1 };
      }
    }
    return undefined;
  }

  public assignVariable(name: string, value: RuntimeValue, span: SourceSpan): void {
    if (this.variables.has(name)) {
      this.assertWritable(name, span);
      this.variables.set(name, cloneValue(value));
      return;
    }
    if (this.parent) {
      this.parent.assignVariable(name, value, span);
      return;
    }
    throw new LexoraRuntimeError(
      'LEX-RUN-008',
      `Cannot update undefined variable '${name}'.`,
      span,
      `Declare '${name}' with 'Remember ${name} as ...' first.`
    );
  }

  public defineFunction(fn: UserFunctionValue): void {
    this.functions.set(fn.name, fn);
  }

  public resolveFunction(name: string): UserFunctionValue | undefined {
    const direct = this.functions.get(name);
    if (direct !== undefined) {
      return direct;
    }
    return this.parent?.resolveFunction(name);
  }

  public defineModule(alias: string, mod: RuntimeModuleNamespace): void {
    this.modules.set(alias, mod);
  }

  public resolveModule(alias: string): RuntimeModuleNamespace | undefined {
    const direct = this.modules.get(alias);
    if (direct !== undefined) {
      return direct;
    }
    return this.parent?.resolveModule(alias);
  }
}
