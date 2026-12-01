import { LexoraRuntimeError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { cloneValue, type RuntimeValue, type UserFunctionValue } from './values.js';

/**
 * Lexical runtime environment frame holding variable and user-function bindings.
 */
export class Environment {
  private readonly variables = new Map<string, RuntimeValue>();
  private readonly functions = new Map<string, UserFunctionValue>();

  constructor(public readonly parent: Environment | undefined = undefined) {}

  public createChild(): Environment {
    return new Environment(this);
  }

  public defineVariable(name: string, value: RuntimeValue): void {
    this.variables.set(name, cloneValue(value));
  }

  public getVariable(name: string, span: SourceSpan): RuntimeValue {
    const direct = this.variables.get(name);
    if (direct !== undefined) {
      return direct;
    }
    if (this.parent) {
      return this.parent.getVariable(name, span);
    }
    throw new LexoraRuntimeError(
      'LEX-RUN-008',
      `Variable '${name}' is not defined at runtime.`,
      span,
      `Declare '${name}' with 'Remember ${name} as ...'.`
    );
  }

  public assignVariable(name: string, value: RuntimeValue, span: SourceSpan): void {
    if (this.variables.has(name)) {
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
}
