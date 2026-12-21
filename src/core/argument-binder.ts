import { LexoraRuntimeError, LexoraSemanticError } from './errors.js';
import type { SourceSpan } from './types.js';

export interface ParameterSpec {
  readonly rest?: boolean;
  readonly name: string;
  readonly span?: SourceSpan | undefined;
  readonly hasDefault: boolean;
}

export interface CallArgumentInput {
  readonly name?: string | undefined;
  readonly nameSpan?: SourceSpan | undefined;
  readonly span: SourceSpan;
  readonly isAndBinaryExpr?: boolean | undefined;
}

export type BoundArgumentSlot<
  P extends ParameterSpec = ParameterSpec,
  A extends CallArgumentInput = CallArgumentInput
> =
  | {
      readonly source: 'argument';
      readonly param: P;
      readonly arg: A;
      readonly index: number;
    }
  | {
      readonly source: 'rest'; readonly param: P; readonly args: readonly A[]; readonly index: number;
    }
  | {
      readonly source: 'default';
      readonly param: P;
      readonly index: number;
    };

export interface BindCallOptions {
  readonly mode?: 'semantic' | 'runtime';
  readonly calleeLabel?: 'Function' | 'Operation';
}

function throwBindingError(
  mode: 'semantic' | 'runtime',
  semanticCode: 'LEX-SEM-005' | 'LEX-SEM-006' | 'LEX-SEM-010',
  message: string,
  span: SourceSpan,
  suggestion?: string
): never {
  if (mode === 'runtime') {
    throw new LexoraRuntimeError('LEX-RUN-008', message, span, suggestion);
  }
  throw new LexoraSemanticError(semanticCode, message, span, suggestion);
}

/**
 * Validates function parameter declarations:
 * - No duplicate parameter names (LEX-SEM-006)
 * - Required parameters must precede optional parameters with defaults (LEX-SEM-010)
 */
export function validateFunctionParameters(
  functionName: string,
  params: readonly ParameterSpec[],
  fallbackSpan?: SourceSpan
): void {
  const seenParams = new Set<string>();
  let firstOptional: ParameterSpec | undefined;

  for (const param of params) {
    if (seenParams.has(param.name)) {
      throw new LexoraSemanticError(
        'LEX-SEM-006',
        `Duplicate parameter name '${param.name}' in function '${functionName}'.`,
        param.span ?? fallbackSpan,
        'Rename one of the parameters so every parameter name is unique.'
      );
    }
    seenParams.add(param.name);

    if (param.rest) {
      if (param !== params.at(-1) || param.hasDefault) throw new LexoraSemanticError('LEX-SEM-010','The remaining parameter must be last and have no default.',param.span);
      continue;
    }
    if (!param.hasDefault) {
      if (firstOptional) {
        throw new LexoraSemanticError(
          'LEX-SEM-010',
          `Required parameter '${param.name}' cannot appear after optional parameter '${firstOptional.name}' in function '${functionName}'.`,
          param.span ?? fallbackSpan,
          `Move '${param.name}' before '${firstOptional.name}' or give '${param.name}' a default value.`
        );
      }
    } else if (!firstOptional) {
      firstOptional = param;
    }
  }
}

/**
 * Resolves positional and named call arguments to ordered parameter slots,
 * applying default placeholders for omitted optional parameters.
 */
export function bindCallArguments<
  P extends ParameterSpec,
  A extends CallArgumentInput
>(
  callee: string,
  params: readonly P[],
  args: readonly A[],
  callSpan: SourceSpan,
  options: BindCallOptions = {}
): BoundArgumentSlot<P, A>[] {
  const mode = options.mode ?? 'semantic';
  const calleeLabel = options.calleeLabel ?? 'Function';

  const tail = params.at(-1);
  if (tail?.rest) {
    const fixed = params.slice(0,-1);
    const rest: A[] = [], normal: A[] = [];
    let named=false;
    for (const arg of args) {
      if (arg.name !== undefined) named = true;
      if (named || normal.length < fixed.length) normal.push(arg);
      else rest.push(arg);
    }
    return [...bindCallArguments(callee,fixed,normal,callSpan,options),{source:'rest',param:tail,args:rest,index:fixed.length}];
  }
  const paramIndexByName = new Map<string, number>();
  let requiredCount = 0;
  for (let i = 0; i < params.length; i++) {
    const param = params[i]!;
    paramIndexByName.set(param.name, i);
    if (!param.hasDefault) {
      requiredCount += 1;
    }
  }

  const slots = new Array<BoundArgumentSlot<P, A> | undefined>(params.length);
  let positionalCount = 0;
  let sawNamed = false;

  for (const arg of args) {
    if (arg.name === undefined) {
      if (sawNamed) {
        throwBindingError(
          mode,
          'LEX-SEM-010',
          `Positional argument cannot appear after named argument in call to '${callee}'.`,
          arg.span,
          'Place all positional arguments before named arguments, or pass this argument by name.'
        );
      }

      if (positionalCount >= params.length) {
        const expectedText =
          requiredCount === params.length
            ? `${params.length}`
            : `${requiredCount} to ${params.length}`;
        throwBindingError(
          mode,
          'LEX-SEM-005',
          `${calleeLabel} '${callee}' expects ${expectedText} argument(s), but got ${args.length}.`,
          callSpan,
          `Pass ${expectedText} argument(s) to '${callee}'.`
        );
      }

      const param = params[positionalCount]!;
      slots[positionalCount] = {
        source: 'argument',
        param,
        arg,
        index: positionalCount
      };
      positionalCount += 1;
      continue;
    }

    sawNamed = true;
    const targetIdx = paramIndexByName.get(arg.name);
    if (targetIdx === undefined) {
      const validParamsHint =
        params.length === 0
          ? `'${callee}' accepts no parameters.`
          : `Valid parameters for '${callee}': ${params.map((p) => p.name).join(', ')}.`;
      throwBindingError(
        mode,
        'LEX-SEM-010',
        `${calleeLabel} '${callee}' has no parameter named '${arg.name}'.`,
        arg.nameSpan ?? arg.span,
        validParamsHint
      );
    }

    const existing = slots[targetIdx];
    if (existing) {
      throwBindingError(
        mode,
        'LEX-SEM-010',
        `Parameter '${arg.name}' received multiple arguments in call to '${callee}'.`,
        arg.nameSpan ?? arg.span,
        `Pass '${arg.name}' only once (either positionally or by name).`
      );
    }

    slots[targetIdx] = {
      source: 'argument',
      param: params[targetIdx]!,
      arg,
      index: targetIdx
    };
  }

  const allParamsRequired = requiredCount === params.length;
  for (let i = 0; i < params.length; i++) {
    if (slots[i] !== undefined) {
      continue;
    }
    const param = params[i]!;
    if (param.hasDefault) {
      slots[i] = {
        source: 'default',
        param,
        index: i
      };
      continue;
    }

    if (!sawNamed && allParamsRequired) {
      let suggestion = `Pass ${params.length} argument(s) to '${callee}'.`;
      if (
        args.length === 1 &&
        args[0]!.isAndBinaryExpr &&
        params.length >= 2
      ) {
        suggestion = `Separate arguments with commas or 'along with'. Try 'Run ${callee} with arg1 along with arg2'.`;
      }
      throwBindingError(
        mode,
        'LEX-SEM-005',
        `${calleeLabel} '${callee}' expects ${params.length} argument(s), but got ${args.length}.`,
        callSpan,
        suggestion
      );
    }

    throwBindingError(
      mode,
      'LEX-SEM-010',
      `Missing required argument for parameter '${param.name}' in call to '${callee}'.`,
      callSpan,
      `Pass '${param.name}' positionally or by name (for example: '${param.name}: ...').`
    );
  }

  return slots as BoundArgumentSlot<P, A>[];
}
