import type {
  BinaryOperator,
  CallExpr,
  CastTargetType,
  Expression,
  FunctionParameter,
  IfBranch,
  Program,
  Statement
} from '../ast/nodes.js';
import { LexoraSyntaxError } from '../core/errors.js';
import { createLocation, createSpan, mergeSpans, type SourceSpan } from '../core/types.js';
import type { Token } from '../lexer/tokens.js';
import type { NormalizedLine, NormalizedToken } from '../normalizer/normalizer.js';
import { RESERVED_KEYWORDS, type ExpressionPhraseKind, type StatementIntent } from '../normalizer/phrase-registry.js';

interface BlockStopCondition {
  readonly stopIntents: ReadonlySet<StatementIntent>;
  readonly openingKind: string;
  readonly openingLine: number;
  readonly expectedCloser: string;
}

/**
 * Deterministic recursive-descent parser for normalized Lexora lines and expressions.
 */
export class Parser {
  private lines: readonly NormalizedLine[] = [];
  private lineIndex = 0;
  private filePath = '<inline>';

  public parse(lines: readonly NormalizedLine[], filePath = '<inline>'): Program {
    this.lines = lines;
    this.lineIndex = 0;
    this.filePath = filePath;

    const statements: Statement[] = [];
    while (!this.isAtEnd()) {
      statements.push(this.parseTopOrBlockStatement());
    }

    const span =
      statements.length > 0
        ? mergeSpans(statements[0]!.span, statements[statements.length - 1]!.span)
        : createSpan(
            this.filePath,
            createLocation(1, 1, 0),
            createLocation(1, 1, 0)
          );

    return {
      kind: 'Program',
      filePath: this.filePath,
      statements,
      span
    };
  }

  private isAtEnd(): boolean {
    return this.lineIndex >= this.lines.length;
  }

  private peekLine(): NormalizedLine | undefined {
    return this.lines[this.lineIndex];
  }

  private advanceLine(): NormalizedLine {
    const line = this.lines[this.lineIndex]!;
    this.lineIndex += 1;
    return line;
  }

  private parseTopOrBlockStatement(): Statement {
    const line = this.peekLine()!;
    switch (line.intent) {
      case 'ELSE_IF':
      case 'ELSE':
      case 'END_IF':
      case 'END_REPEAT':
      case 'END_FOR':
      case 'END_FUNC':
        throw new LexoraSyntaxError(
          'LEX-SYN-008',
          `Unexpected '${line.rawText.trim()}' with no matching opening block.`,
          line.headerSpan,
          this.suggestionForUnexpectedCloser(line.intent),
          line.rawText
        );
      default:
        return this.parseStatement();
    }
  }

  private parseBlock(stop: BlockStopCondition): { statements: Statement[]; closingLine: NormalizedLine } {
    const statements: Statement[] = [];

    while (!this.isAtEnd()) {
      const next = this.peekLine()!;
      if (stop.stopIntents.has(next.intent)) {
        return { statements, closingLine: this.advanceLine() };
      }

      if (
        next.intent === 'ELSE_IF' ||
        next.intent === 'ELSE' ||
        next.intent === 'END_IF' ||
        next.intent === 'END_REPEAT' ||
        next.intent === 'END_FOR' ||
        next.intent === 'END_FUNC'
      ) {
        throw new LexoraSyntaxError(
          'LEX-SYN-008',
          `Expected '${stop.expectedCloser}' to close '${stop.openingKind}' from line ${stop.openingLine}, but found '${next.rawText.trim()}'.`,
          next.headerSpan,
          `Close the '${stop.openingKind}' block with '${stop.expectedCloser}' first.`,
          next.rawText
        );
      }

      statements.push(this.parseStatement());
    }

    const lastSpan =
      this.lines.length > 0
        ? this.lines[this.lines.length - 1]!.headerSpan
        : createSpan(this.filePath, createLocation(1, 1, 0), createLocation(1, 1, 0));

    throw new LexoraSyntaxError(
      'LEX-SYN-009',
      `Unclosed '${stop.openingKind}' block opened on line ${stop.openingLine}.`,
      lastSpan,
      `Add '${stop.expectedCloser}' before the end of the file.`
    );
  }

  private parseStatement(): Statement {
    const line = this.advanceLine();

    switch (line.intent) {
      case 'OUTPUT':
        return this.parseOutputStatement(line);
      case 'DECLARE_VAR':
        return this.parseVarDeclaration(line, 'as');
      case 'DECLARE_VAR_LET':
        return this.parseVarDeclaration(line, 'be');
      case 'ASSIGN_VAR':
        return this.parseVarAssignment(line);
      case 'ADD_TO':
        return this.parseAddTo(line, 'add_or_append');
      case 'APPEND_TO':
        return this.parseAddTo(line, 'append_only');
      case 'INCREASE_BY':
        return this.parseTargetByOperand(line, '+');
      case 'DECREASE_BY':
        return this.parseTargetByOperand(line, '-');
      case 'MULTIPLY_BY':
        return this.parseTargetByOperand(line, '*');
      case 'DIVIDE_BY':
        return this.parseTargetByOperand(line, '/');
      case 'SUBTRACT_FROM':
        return this.parseSubtractFrom(line);
      case 'IF_START':
        return this.parseIfStatement(line);
      case 'REPEAT_START':
        return this.parseRepeatStatement(line);
      case 'FOR_EACH_START':
        return this.parseForEachStatement(line);
      case 'FUNC_DECL':
        return this.parseFunctionDeclaration(line);
      case 'CALL_STMT':
        return this.parseCallStatement(line);
      case 'RETURN':
        return this.parseReturnStatement(line);
      default:
        throw new LexoraSyntaxError(
          'LEX-SYN-008',
          `Unexpected '${line.rawText.trim()}'.`,
          line.headerSpan,
          this.suggestionForUnexpectedCloser(line.intent),
          line.rawText
        );
    }
  }

  private suggestionForUnexpectedCloser(intent: StatementIntent): string {
    switch (intent) {
      case 'ELSE_IF':
      case 'ELSE':
      case 'END_IF':
        return "Place 'Otherwise if', 'Otherwise', and 'End if' inside an 'If ...' block.";
      case 'END_REPEAT':
        return "Place 'End repeat' at the end of a 'Repeat <N> times' loop.";
      case 'END_FOR':
        return "Place 'End for' at the end of a 'For each <item> in <list>' loop.";
      case 'END_FUNC':
        return "Place 'End function' at the end of a 'Create a function called ...' block.";
      default:
        return 'Check block opening and closing statements.';
    }
  }

  private parseOutputStatement(line: NormalizedLine): Statement {
    if (line.tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Expected a value or expression after output instruction.',
        line.headerSpan,
        'Provide something to output (for example: \'Say "Welcome to Lexora"\').',
        line.rawText
      );
    }
    const expr = this.parseFullExpression(line.tokens, line.rawText);
    return {
      kind: 'OutputStatement',
      expression: expr,
      span: mergeSpans(line.headerSpan, expr.span)
    };
  }

  private parseVarDeclaration(line: NormalizedLine, keyword: 'as' | 'be'): Statement {
    const delimIdx = this.findRawWord(line.tokens, keyword);
    if (delimIdx === -1) {
      const example = keyword === 'as' ? 'Remember my name as "Rahul"' : 'Let my name be "Rahul"';
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        `Expected '${keyword}' after variable name.`,
        line.headerSpan,
        `Write '${example}'.`,
        line.rawText
      );
    }

    const nameTokens = line.tokens.slice(0, delimIdx);
    const exprTokens = line.tokens.slice(delimIdx + 1);
    const { name, span: nameSpan } = this.parseIdentifierSlice(
      nameTokens,
      line.headerSpan,
      line.rawText,
      'variable'
    );

    if (exprTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected an initial value after '${keyword}' for variable '${name}'.`,
        line.tokens[delimIdx]!.span,
        `Provide a value (for example: 'Remember ${name} as 0').`,
        line.rawText
      );
    }

    const initializer = this.parseFullExpression(exprTokens, line.rawText);
    return {
      kind: 'VarDeclarationStatement',
      name,
      nameSpan,
      initializer,
      span: mergeSpans(line.headerSpan, initializer.span)
    };
  }

  private parseVarAssignment(line: NormalizedLine): Statement {
    const delimIdx = this.findRawWord(line.tokens, 'to');
    if (delimIdx === -1) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'to' after variable name in assignment.",
        line.headerSpan,
        "Write 'Set <variable> to <value>' (for example: 'Set my age to 30').",
        line.rawText
      );
    }

    const nameTokens = line.tokens.slice(0, delimIdx);
    const exprTokens = line.tokens.slice(delimIdx + 1);
    const { name, span: nameSpan } = this.parseIdentifierSlice(
      nameTokens,
      line.headerSpan,
      line.rawText,
      'variable'
    );

    if (exprTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected a new value after 'to' for variable '${name}'.`,
        line.tokens[delimIdx]!.span,
        `Provide a value (for example: 'Set ${name} to 10').`,
        line.rawText
      );
    }

    const value = this.parseFullExpression(exprTokens, line.rawText);
    return {
      kind: 'VarAssignmentStatement',
      name,
      nameSpan,
      value,
      span: mergeSpans(line.headerSpan, value.span)
    };
  }

  private parseAddTo(line: NormalizedLine, mode: 'add_or_append' | 'append_only'): Statement {
    const delimIdx = this.findRawWord(line.tokens, 'to');
    if (delimIdx === -1) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        `Expected 'to <variable>' in '${mode === 'append_only' ? 'Append' : 'Add'}' statement.`,
        line.headerSpan,
        "Write 'Add 5 to my age' or 'Add \"mango\" to fruits'.",
        line.rawText
      );
    }

    const valueTokens = line.tokens.slice(0, delimIdx);
    const targetTokens = line.tokens.slice(delimIdx + 1);
    if (valueTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a value before 'to'.",
        line.tokens[delimIdx]!.span,
        "Write 'Add 5 to my age'.",
        line.rawText
      );
    }

    const value = this.parseFullExpression(valueTokens, line.rawText);
    const { name: target, span: targetSpan } = this.parseIdentifierSlice(
      targetTokens,
      line.tokens[delimIdx]!.span,
      line.rawText,
      'variable'
    );

    return {
      kind: 'AddToStatement',
      target,
      targetSpan,
      value,
      mode,
      span: mergeSpans(line.headerSpan, targetSpan)
    };
  }

  private parseTargetByOperand(line: NormalizedLine, operator: '+' | '-' | '*' | '/'): Statement {
    const delimIdx = this.findRawWord(line.tokens, 'by');
    if (delimIdx === -1) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'by <value>' in arithmetic update statement.",
        line.headerSpan,
        "Write 'Increase score by 10' or 'Multiply price by 2'.",
        line.rawText
      );
    }

    const targetTokens = line.tokens.slice(0, delimIdx);
    const operandTokens = line.tokens.slice(delimIdx + 1);
    const { name: target, span: targetSpan } = this.parseIdentifierSlice(
      targetTokens,
      line.headerSpan,
      line.rawText,
      'variable'
    );

    if (operandTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected an amount after 'by' for '${target}'.`,
        line.tokens[delimIdx]!.span,
        `Provide a numeric expression after 'by'.`,
        line.rawText
      );
    }

    const operand = this.parseFullExpression(operandTokens, line.rawText);
    return {
      kind: 'CompoundMathStatement',
      operator,
      target,
      targetSpan,
      operand,
      span: mergeSpans(line.headerSpan, operand.span)
    };
  }

  private parseSubtractFrom(line: NormalizedLine): Statement {
    const delimIdx = this.findRawWord(line.tokens, 'from');
    if (delimIdx === -1) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'from <variable>' in 'Subtract' statement.",
        line.headerSpan,
        "Write 'Subtract 3 from my age'.",
        line.rawText
      );
    }

    const operandTokens = line.tokens.slice(0, delimIdx);
    const targetTokens = line.tokens.slice(delimIdx + 1);
    if (operandTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a numeric expression before 'from'.",
        line.tokens[delimIdx]!.span,
        "Write 'Subtract 3 from my age'.",
        line.rawText
      );
    }

    const operand = this.parseFullExpression(operandTokens, line.rawText);
    const { name: target, span: targetSpan } = this.parseIdentifierSlice(
      targetTokens,
      line.tokens[delimIdx]!.span,
      line.rawText,
      'variable'
    );

    return {
      kind: 'CompoundMathStatement',
      operator: '-',
      target,
      targetSpan,
      operand,
      span: mergeSpans(line.headerSpan, targetSpan)
    };
  }

  private parseIfStatement(ifLine: NormalizedLine): Statement {
    if (ifLine.tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a condition after 'If'.",
        ifLine.headerSpan,
        "Write 'If my age is at least 18'.",
        ifLine.rawText
      );
    }

    const branches: IfBranch[] = [];
    let currentHeader = ifLine;
    let currentCondition = this.parseFullExpression(ifLine.tokens, ifLine.rawText);
    let elseBranch: Statement[] | undefined;
    let finalCloser: NormalizedLine;

    while (true) {
      const { statements, closingLine } = this.parseBlock({
        stopIntents: new Set<StatementIntent>(['ELSE_IF', 'ELSE', 'END_IF']),
        openingKind: 'If',
        openingLine: ifLine.lineNumber,
        expectedCloser: 'End if'
      });

      branches.push({
        condition: currentCondition,
        body: statements,
        span: mergeSpans(currentHeader.headerSpan, closingLine.headerSpan)
      });

      if (closingLine.intent === 'ELSE_IF') {
        if (closingLine.tokens.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            "Expected a condition after 'Otherwise if'.",
            closingLine.headerSpan,
            "Write 'Otherwise if my age is at least 13'.",
            closingLine.rawText
          );
        }
        currentHeader = closingLine;
        currentCondition = this.parseFullExpression(closingLine.tokens, closingLine.rawText);
        continue;
      }

      if (closingLine.intent === 'ELSE') {
        this.assertNoTrailingTokens(closingLine, 'Otherwise');
        const elseResult = this.parseBlock({
          stopIntents: new Set<StatementIntent>(['END_IF']),
          openingKind: 'Otherwise',
          openingLine: closingLine.lineNumber,
          expectedCloser: 'End if'
        });
        elseBranch = elseResult.statements;
        finalCloser = elseResult.closingLine;
        this.assertNoTrailingTokens(finalCloser, 'End if');
        break;
      }

      // END_IF
      finalCloser = closingLine;
      this.assertNoTrailingTokens(finalCloser, 'End if');
      break;
    }

    return {
      kind: 'IfStatement',
      branches,
      elseBranch,
      span: mergeSpans(ifLine.headerSpan, finalCloser.headerSpan)
    };
  }

  private parseRepeatStatement(repeatLine: NormalizedLine): Statement {
    if (repeatLine.tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected a count and 'times' after 'Repeat'.",
        repeatLine.headerSpan,
        "Write 'Repeat 5 times'.",
        repeatLine.rawText
      );
    }

    const last = repeatLine.tokens[repeatLine.tokens.length - 1]!;
    if (
      last.kind !== 'RAW' ||
      last.token.kind !== 'WORD' ||
      (last.token.lower !== 'times' && last.token.lower !== 'time')
    ) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'times' at the end of 'Repeat' statement.",
        last.span,
        "Write 'Repeat 5 times'.",
        repeatLine.rawText
      );
    }

    const countTokens = repeatLine.tokens.slice(0, -1);
    if (countTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a repeat count before 'times'.",
        last.span,
        "Write 'Repeat 5 times'.",
        repeatLine.rawText
      );
    }

    const count = this.parseFullExpression(countTokens, repeatLine.rawText);
    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>(['END_REPEAT']),
      openingKind: 'Repeat',
      openingLine: repeatLine.lineNumber,
      expectedCloser: 'End repeat'
    });
    this.assertNoTrailingTokens(closingLine, 'End repeat');

    return {
      kind: 'RepeatStatement',
      count,
      body: statements,
      span: mergeSpans(repeatLine.headerSpan, closingLine.headerSpan)
    };
  }

  private parseForEachStatement(forLine: NormalizedLine): Statement {
    const inIdx = this.findRawWord(forLine.tokens, 'in');
    if (inIdx === -1) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'in <list>' in 'For each' loop.",
        forLine.headerSpan,
        "Write 'For each item in fruits'.",
        forLine.rawText
      );
    }

    const itemTokens = forLine.tokens.slice(0, inIdx);
    const iterTokens = forLine.tokens.slice(inIdx + 1);

    const { name: itemName, span: itemSpan } = this.parseIdentifierSlice(
      itemTokens,
      forLine.headerSpan,
      forLine.rawText,
      'loop variable'
    );

    if (iterTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a list expression after 'in'.",
        forLine.tokens[inIdx]!.span,
        `Write 'For each ${itemName} in my list'.`,
        forLine.rawText
      );
    }

    const iterable = this.parseFullExpression(iterTokens, forLine.rawText);
    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>(['END_FOR']),
      openingKind: 'For each',
      openingLine: forLine.lineNumber,
      expectedCloser: 'End for'
    });
    this.assertNoTrailingTokens(closingLine, 'End for');

    return {
      kind: 'ForEachStatement',
      itemName,
      itemSpan,
      iterable,
      body: statements,
      span: mergeSpans(forLine.headerSpan, closingLine.headerSpan)
    };
  }

  private parseFunctionDeclaration(funcLine: NormalizedLine): Statement {
    const tokens = funcLine.tokens;
    const thatIdx = this.findThatAcceptsIndex(tokens, funcLine.rawText);

    const nameTokens = thatIdx === -1 ? tokens : tokens.slice(0, thatIdx);
    const { name, span: nameSpan } = this.parseIdentifierSlice(
      nameTokens,
      funcLine.headerSpan,
      funcLine.rawText,
      'function'
    );

    const params: FunctionParameter[] = [];
    if (thatIdx !== -1) {
      const paramTokens = tokens.slice(thatIdx + 2);
      if (paramTokens.length === 0) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Expected parameter names after 'that accepts'.",
          tokens[thatIdx + 1]!.span,
          "Write 'that accepts name' or omit 'that accepts' if the function takes no inputs.",
          funcLine.rawText
        );
      }

      const parsedParams = this.parseParameterList(paramTokens, funcLine.rawText);
      params.push(...parsedParams);
    }

    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>(['END_FUNC']),
      openingKind: 'Function',
      openingLine: funcLine.lineNumber,
      expectedCloser: 'End function'
    });
    this.assertNoTrailingTokens(closingLine, 'End function');

    return {
      kind: 'FunctionDeclaration',
      name,
      nameSpan,
      params,
      body: statements,
      span: mergeSpans(funcLine.headerSpan, closingLine.headerSpan)
    };
  }

  private findThatAcceptsIndex(tokens: readonly NormalizedToken[], rawText: string): number {
    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i]!;
      if (a.kind === 'RAW' && a.token.kind === 'WORD' && a.token.lower === 'that') {
        const b = tokens[i + 1];
        if (!b) {
          throw new LexoraSyntaxError(
            'LEX-SYN-006',
            "Incomplete 'that' clause in function declaration.",
            a.span,
            "Write 'that accepts <parameters>' or omit 'that' if the function takes no inputs.",
            rawText
          );
        }
        if (b.kind === 'RAW' && b.token.kind === 'WORD' && b.token.lower === 'accepts') {
          return i;
        }
        throw new LexoraSyntaxError(
          'LEX-SYN-006',
          `Unexpected 'that ${this.tokenText(b)}' in function declaration.`,
          mergeSpans(a.span, b.span),
          "Use 'that accepts <parameters>' to declare function inputs.",
          rawText
        );
      }
    }
    return -1;
  }

  private parseParameterList(
    tokens: readonly NormalizedToken[],
    rawText: string
  ): FunctionParameter[] {
    if (
      tokens.length === 1 &&
      tokens[0]!.kind === 'RAW' &&
      tokens[0]!.token.kind === 'WORD' &&
      tokens[0]!.token.lower === 'nothing'
    ) {
      return [];
    }

    const groups: NormalizedToken[][] = [[]];
    for (let i = 0; i < tokens.length; i++) {
      const nt = tokens[i]!;
      if (nt.kind === 'RAW' && nt.token.kind === 'COMMA') {
        if (groups[groups.length - 1]!.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            'Unexpected comma in parameter list.',
            nt.span,
            'Separate parameter names cleanly (for example: \'that accepts a, b, and c\').',
            rawText
          );
        }
        groups.push([]);
        // Skip optional Oxford 'and' right after comma
        const next = tokens[i + 1];
        if (next && next.kind === 'RAW' && next.token.kind === 'WORD' && next.token.lower === 'and') {
          i += 1;
        }
        continue;
      }

      if (nt.kind === 'RAW' && nt.token.kind === 'WORD' && nt.token.lower === 'and') {
        if (groups[groups.length - 1]!.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            "Unexpected 'and' in parameter list.",
            nt.span,
            "Write 'that accepts a and b'.",
            rawText
          );
        }
        groups.push([]);
        continue;
      }

      groups[groups.length - 1]!.push(nt);
    }

    const lastGroup = groups[groups.length - 1]!;
    if (lastGroup.length === 0) {
      const lastTok = tokens[tokens.length - 1]!;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Trailing separator in parameter list.',
        lastTok.span,
        'Remove the trailing comma or add the missing parameter name.',
        rawText
      );
    }

    return groups.map((group) =>
      this.parseIdentifierSlice(group, group[0]!.span, rawText, 'parameter')
    );
  }

  private parseCallStatement(line: NormalizedLine): Statement {
    const withIdx = this.findRawWord(line.tokens, 'with');
    const nameTokens = withIdx === -1 ? line.tokens : line.tokens.slice(0, withIdx);

    if (withIdx === -1 && nameTokens.length >= 2) {
      const firstWord = nameTokens[0]!;
      if (firstWord.kind === 'RAW' && firstWord.token.kind === 'WORD') {
        const nonWordIdx = nameTokens.findIndex(
          (nt) => nt.kind !== 'RAW' || nt.token.kind !== 'WORD'
        );
        if (nonWordIdx > 0) {
          const fnPrefix = nameTokens
            .slice(0, nonWordIdx)
            .map((nt) => (nt.kind === 'RAW' ? nt.token.lexeme : nt.canonical))
            .join(' ');
          throw new LexoraSyntaxError(
            'LEX-SYN-006',
            `Expected 'with' before arguments when calling '${fnPrefix}'.`,
            nameTokens[nonWordIdx]!.span,
            `Write 'Run ${fnPrefix} with ...' to pass arguments.`,
            line.rawText
          );
        }
      }
    }

    const { name: callee, span: calleeSpan } = this.parseIdentifierSlice(
      nameTokens,
      line.headerSpan,
      line.rawText,
      'function'
    );

    let args: Expression[] = [];
    if (withIdx !== -1) {
      const argTokens = line.tokens.slice(withIdx + 1);
      if (argTokens.length === 0) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected arguments after 'with' when calling '${callee}'.`,
          line.tokens[withIdx]!.span,
          `Provide arguments (for example: 'Run ${callee} with 1, 2') or omit 'with'.`,
          line.rawText
        );
      }
      args = this.parseFullArgList(argTokens, line.rawText);
    }

    const endSpan =
      args.length > 0 ? args[args.length - 1]!.span : calleeSpan;
    return {
      kind: 'CallStatement',
      callee,
      calleeSpan,
      args,
      span: mergeSpans(line.headerSpan, endSpan)
    };
  }

  private parseReturnStatement(line: NormalizedLine): Statement {
    if (line.tokens.length === 0) {
      return {
        kind: 'ReturnStatement',
        value: undefined,
        span: line.headerSpan
      };
    }

    const value = this.parseFullExpression(line.tokens, line.rawText);
    return {
      kind: 'ReturnStatement',
      value,
      span: mergeSpans(line.headerSpan, value.span)
    };
  }

  private assertNoTrailingTokens(line: NormalizedLine, directive: string): void {
    if (line.tokens.length > 0) {
      const extra = line.tokens[0]!;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Unexpected '${this.tokenText(extra)}' after '${directive}'.`,
        extra.span,
        `'${directive}' must appear on its own line without extra expressions.`,
        line.rawText
      );
    }
  }

  private findRawWord(tokens: readonly NormalizedToken[], lowerWord: string): number {
    let parenDepth = 0;
    let bracketDepth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const nt = tokens[i]!;
      if (nt.kind === 'RAW') {
        if (nt.token.kind === 'LPAREN') parenDepth += 1;
        else if (nt.token.kind === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
        else if (nt.token.kind === 'LBRACKET') bracketDepth += 1;
        else if (nt.token.kind === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
        else if (
          parenDepth === 0 &&
          bracketDepth === 0 &&
          nt.token.kind === 'WORD' &&
          nt.token.lower === lowerWord
        ) {
          return i;
        }
      }
    }
    return -1;
  }

  private parseIdentifierSlice(
    tokens: readonly NormalizedToken[],
    fallbackSpan: SourceSpan,
    rawText: string,
    role: string
  ): { name: string; span: SourceSpan } {
    if (tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        `Expected a ${role} name.`,
        fallbackSpan,
        `Provide a descriptive ${role} name made of words (for example: 'my value').`,
        rawText
      );
    }

    const words: Token[] = [];
    for (const nt of tokens) {
      if (nt.kind !== 'RAW' || nt.token.kind !== 'WORD') {
        const badText = this.tokenText(nt);
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          `Invalid ${role} name containing '${badText}'.`,
          nt.span,
          `A ${role} name must consist only of words (letters, digits after the first character, or underscores).`,
          rawText
        );
      }

      if (RESERVED_KEYWORDS.has(nt.token.lower)) {
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          `'${nt.token.lexeme}' is a reserved Lexora keyword and cannot be used in a ${role} name.`,
          nt.span,
          `Choose a non-reserved word instead of '${nt.token.lexeme}'.`,
          rawText
        );
      }

      words.push(nt.token);
    }

    return {
      name: words.map((w) => w.lexeme).join(' '),
      span: mergeSpans(words[0]!.span, words[words.length - 1]!.span)
    };
  }

  private parseFullExpression(tokens: readonly NormalizedToken[], rawText: string): Expression {
    const parser = new ExpressionParser(tokens, rawText);
    const expr = parser.parseExpression();
    parser.expectEnd();
    return expr;
  }

  private parseFullArgList(tokens: readonly NormalizedToken[], rawText: string): Expression[] {
    const parser = new ExpressionParser(tokens, rawText);
    const args = parser.parseArgList();
    parser.expectEnd();
    return args;
  }

  private tokenText(nt: NormalizedToken): string {
    return nt.kind === 'RAW' ? nt.token.lexeme : nt.canonical;
  }
}

class ExpressionParser {
  private pos = 0;

  constructor(
    private readonly tokens: readonly NormalizedToken[],
    private readonly rawText: string
  ) {}

  public isAtEnd(): boolean {
    return this.pos >= this.tokens.length;
  }

  public peek(offset = 0): NormalizedToken | undefined {
    return this.tokens[this.pos + offset];
  }

  private advance(): NormalizedToken {
    const tok = this.tokens[this.pos]!;
    this.pos += 1;
    return tok;
  }

  public expectEnd(): void {
    if (!this.isAtEnd()) {
      const extra = this.peek()!;
      if (extra.kind === 'RAW' && extra.token.kind === 'COLON') {
        throw new LexoraSyntaxError(
          'LEX-SYN-011',
          "Unexpected ':' at the end of a non-block statement.",
          extra.span,
          "Only block headers ('If', 'Otherwise', 'Repeat', 'For each', 'Create a function') allow ':'.",
          this.rawText
        );
      }
      if (extra.kind === 'RAW' && extra.token.kind === 'SEMICOLON') {
        throw new LexoraSyntaxError(
          'LEX-SYN-011',
          "Lexora does not use semicolons ';'.",
          extra.span,
          'Remove the semicolon and place each instruction on its own line.',
          this.rawText
        );
      }
      if (extra.kind === 'RAW' && extra.token.kind === 'LPAREN') {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Unexpected '(' after identifier or expression.",
          extra.span,
          "To call a function in Lexora, write 'run <name> with <args>' or 'the result of running <name> with <args>'.",
          this.rawText
        );
      }
      if (extra.kind === 'RAW' && extra.token.kind === 'EQUALS') {
        throw new LexoraSyntaxError(
          'LEX-SYN-011',
          "Lexora does not use '=' in expressions.",
          extra.span,
          "Use 'is' or 'is equal to' for equality comparisons.",
          this.rawText
        );
      }
      if (this.matchComparisonOpPeek()) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          'Chained comparisons without logical connectors are not supported.',
          extra.span,
          "Combine comparisons explicitly using 'and' or 'or' (for example: 'x > 1 and x < 10').",
          this.rawText
        );
      }
      const label = extra.kind === 'RAW' ? extra.token.lexeme : extra.canonical;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Unexpected '${label}' in expression.`,
        extra.span,
        'Check for missing operators, commas, or extra words.',
        this.rawText
      );
    }
  }

  public parseExpression(): Expression {
    return this.parseOr();
  }

  public parseArgList(): Expression[] {
    const items: Expression[] = [this.parseExpression()];
    while (!this.isAtEnd()) {
      const next = this.peek()!;
      if (next.kind === 'RAW' && next.token.kind === 'COMMA') {
        const comma = this.advance();
        // Skip optional Oxford comma `and`
        const afterComma = this.peek();
        if (afterComma && afterComma.kind === 'EXPR_PHRASE' && afterComma.phraseKind === 'OP_AND') {
          this.advance();
        }
        if (this.isAtEnd()) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            'Expected an expression after comma.',
            comma.span,
            'Remove the trailing comma or add the next item.',
            this.rawText
          );
        }
        items.push(this.parseExpression());
        continue;
      }
      break;
    }
    return items;
  }

  private parseOr(): Expression {
    let left = this.parseAnd();
    while (this.matchPhrase('OP_OR')) {
      const right = this.parseAnd();
      left = {
        kind: 'BinaryExpr',
        operator: 'or',
        left,
        right,
        span: mergeSpans(left.span, right.span)
      };
    }
    return left;
  }

  private parseAnd(): Expression {
    let left = this.parseNot();
    while (this.matchPhrase('OP_AND')) {
      const right = this.parseNot();
      left = {
        kind: 'BinaryExpr',
        operator: 'and',
        left,
        right,
        span: mergeSpans(left.span, right.span)
      };
    }
    return left;
  }

  private parseNot(): Expression {
    const next = this.peek();
    if (next?.kind === 'EXPR_PHRASE' && next.phraseKind === 'OP_NOT') {
      const opTok = this.advance();
      const operand = this.parseNot();
      return {
        kind: 'UnaryExpr',
        operator: 'not',
        operand,
        span: mergeSpans(opTok.span, operand.span)
      };
    }
    return this.parseComparison();
  }

  private parseComparison(): Expression {
    const left = this.parseAdditive();
    const op = this.consumeComparisonOp();
    if (!op) {
      return left;
    }
    const right = this.parseAdditive();
    return {
      kind: 'BinaryExpr',
      operator: op,
      left,
      right,
      span: mergeSpans(left.span, right.span)
    };
  }

  private matchComparisonOpPeek(): BinaryOperator | undefined {
    const next = this.peek();
    if (!next) return undefined;

    if (next.kind === 'EXPR_PHRASE') {
      const map: Partial<Record<ExpressionPhraseKind, BinaryOperator>> = {
        OP_EQ: '==',
        OP_NEQ: '!=',
        OP_GT: '>',
        OP_LT: '<',
        OP_GTE: '>=',
        OP_LTE: '<=',
        OP_CONTAINS: 'contains'
      };
      return map[next.phraseKind];
    }

    if (next.kind === 'RAW') {
      switch (next.token.kind) {
        case 'EQ_EQ':
          return '==';
        case 'BANG_EQ':
          return '!=';
        case 'GT':
          return '>';
        case 'LT':
          return '<';
        case 'GTE':
          return '>=';
        case 'LTE':
          return '<=';
        default:
          return undefined;
      }
    }
    return undefined;
  }

  private consumeComparisonOp(): BinaryOperator | undefined {
    const op = this.matchComparisonOpPeek();
    if (op !== undefined) {
      this.advance();
    }
    return op;
  }

  private parseAdditive(): Expression {
    let left = this.parseMultiplicative();

    while (!this.isAtEnd()) {
      const next = this.peek()!;
      let op: '+' | '-' | 'concat' | undefined;
      if (next.kind === 'RAW') {
        if (next.token.kind === 'PLUS') op = '+';
        else if (next.token.kind === 'MINUS') op = '-';
      } else if (next.kind === 'EXPR_PHRASE') {
        if (next.phraseKind === 'OP_PLUS') op = '+';
        else if (next.phraseKind === 'OP_MINUS') op = '-';
        else if (next.phraseKind === 'OP_CONCAT') op = 'concat';
      }

      if (!op) break;
      this.advance();
      const right = this.parseMultiplicative();
      left = {
        kind: 'BinaryExpr',
        operator: op,
        left,
        right,
        span: mergeSpans(left.span, right.span)
      };
    }

    return left;
  }

  private parseMultiplicative(): Expression {
    let left = this.parseCast();

    while (!this.isAtEnd()) {
      const next = this.peek()!;
      let op: '*' | '/' | '%' | undefined;
      if (next.kind === 'RAW') {
        if (next.token.kind === 'STAR') op = '*';
        else if (next.token.kind === 'SLASH') op = '/';
        else if (next.token.kind === 'PERCENT') op = '%';
      } else if (next.kind === 'EXPR_PHRASE') {
        if (next.phraseKind === 'OP_MUL') op = '*';
        else if (next.phraseKind === 'OP_DIV') op = '/';
        else if (next.phraseKind === 'OP_MOD') op = '%';
      }

      if (!op) break;
      this.advance();
      const right = this.parseCast();
      left = {
        kind: 'BinaryExpr',
        operator: op,
        left,
        right,
        span: mergeSpans(left.span, right.span)
      };
    }

    return left;
  }

  private parseCast(): Expression {
    let expr = this.parseUnary();
    while (!this.isAtEnd()) {
      const next = this.peek()!;
      if (next.kind !== 'EXPR_PHRASE') break;
      let targetType: CastTargetType | undefined;
      if (next.phraseKind === 'AS_TEXT') targetType = 'text';
      else if (next.phraseKind === 'AS_INTEGER') targetType = 'integer';
      else if (next.phraseKind === 'AS_DECIMAL') targetType = 'decimal';

      if (!targetType) break;
      const castTok = this.advance();
      expr = {
        kind: 'CastExpr',
        expression: expr,
        targetType,
        span: mergeSpans(expr.span, castTok.span)
      };
    }
    return expr;
  }

  private parseUnary(): Expression {
    const next = this.peek();
    if (next?.kind === 'RAW' && next.token.kind === 'MINUS') {
      const opTok = this.advance();
      const operand = this.parseUnary();
      return {
        kind: 'UnaryExpr',
        operator: '-',
        operand,
        span: mergeSpans(opTok.span, operand.span)
      };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expression {
    if (this.isAtEnd()) {
      const last = this.tokens[this.tokens.length - 1];
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Unexpected end of expression.',
        last?.span,
        'Complete the expression with a value, variable, or closing parenthesis.',
        this.rawText
      );
    }

    const current = this.peek()!;

    // Expression phrases
    if (current.kind === 'EXPR_PHRASE') {
      switch (current.phraseKind) {
        case 'BOOL_TRUE':
          this.advance();
          return { kind: 'BooleanLiteral', value: true, span: current.span };
        case 'BOOL_FALSE':
          this.advance();
          return { kind: 'BooleanLiteral', value: false, span: current.span };
        case 'NOTHING':
          this.advance();
          return { kind: 'NothingLiteral', span: current.span };
        case 'EMPTY_LIST':
          this.advance();
          return { kind: 'ListLiteral', elements: [], span: current.span };
        case 'LIST_OF': {
          const header = this.advance();
          if (this.isAtEnd()) {
            throw new LexoraSyntaxError(
              'LEX-SYN-010',
              "Expected items after 'a list of'.",
              header.span,
              "Write 'a list of 1, 2, 3' or 'an empty list'.",
              this.rawText
            );
          }
          const elements = this.parseAdditiveCommaList(
            'Expected a list item after comma.',
            'Remove the trailing comma or add another item.'
          );
          return {
            kind: 'ListLiteral',
            elements,
            span: mergeSpans(header.span, elements[elements.length - 1]!.span)
          };
        }
        case 'FIRST_ITEM': {
          const header = this.advance();
          const list = this.parseTargetExpr(header.span);
          return {
            kind: 'ListAccessExpr',
            list,
            mode: 'first',
            index: undefined,
            span: mergeSpans(header.span, list.span)
          };
        }
        case 'LAST_ITEM': {
          const header = this.advance();
          const list = this.parseTargetExpr(header.span);
          return {
            kind: 'ListAccessExpr',
            list,
            mode: 'last',
            index: undefined,
            span: mergeSpans(header.span, list.span)
          };
        }
        case 'LENGTH_OF': {
          const header = this.advance();
          const target = this.parseTargetExpr(header.span);
          return {
            kind: 'LengthExpr',
            target,
            span: mergeSpans(header.span, target.span)
          };
        }
        case 'CALL_EXPR':
          return this.parseCallExpr();
        default:
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            `Unexpected '${current.canonical}' where a value or variable was expected.`,
            current.span,
            'Provide a literal, variable name, or parenthesized expression.',
            this.rawText
          );
      }
    }

    // Raw tokens
    const tok = current.token;

    if (tok.kind === 'LPAREN') {
      const open = this.advance();
      if (this.isAtEnd()) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Unclosed '(' in expression.",
          open.span,
          "Add a matching ')' to close the group.",
          this.rawText
        );
      }
      const inner = this.parseExpression();
      const close = this.peek();
      if (!close || close.kind !== 'RAW' || close.token.kind !== 'RPAREN') {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Expected closing ')' in expression.",
          close?.span ?? inner.span,
          "Add ')' after the grouped expression.",
          this.rawText
        );
      }
      this.advance();
      return { ...inner, span: mergeSpans(open.span, close.span) };
    }

    if (tok.kind === 'LBRACKET') {
      const open = this.advance();
      const next = this.peek();
      if (next?.kind === 'RAW' && next.token.kind === 'RBRACKET') {
        const close = this.advance();
        return { kind: 'ListLiteral', elements: [], span: mergeSpans(open.span, close.span) };
      }
      const elements = this.parseArgList();
      const close = this.peek();
      if (!close || close.kind !== 'RAW' || close.token.kind !== 'RBRACKET') {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Expected closing ']' for list literal.",
          close?.span ?? open.span,
          "Close the list with ']' (for example: '[1, 2, 3]').",
          this.rawText
        );
      }
      this.advance();
      return { kind: 'ListLiteral', elements, span: mergeSpans(open.span, close.span) };
    }

    if (tok.kind === 'STRING') {
      this.advance();
      return { kind: 'StringLiteral', value: tok.stringValue ?? '', span: tok.span };
    }

    if (tok.kind === 'INTEGER') {
      this.advance();
      return { kind: 'IntegerLiteral', value: tok.numericValue ?? 0, span: tok.span };
    }

    if (tok.kind === 'DECIMAL') {
      this.advance();
      return { kind: 'DecimalLiteral', value: tok.numericValue ?? 0, span: tok.span };
    }

    // Contextual `item <index> of/in <list>` or `the item <index> of/in <list>`
    if (tok.kind === 'WORD' && this.startsIndexedItemAccess()) {
      return this.parseIndexedItemAccess();
    }

    if (tok.kind === 'WORD') {
      return this.parseIdentifierExpr();
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-010',
      `Unexpected '${tok.lexeme}' where a value or expression was expected.`,
      tok.span,
      'Check expression syntax around this token.',
      this.rawText
    );
  }

  /**
   * Parses comma-separated (with optional Oxford `and`) items at additive precedence so
   * enclosing comparisons and logical operators are not consumed by lists or calls.
   */
  private parseAdditiveCommaList(trailingCommaMessage: string, suggestion: string): Expression[] {
    const items: Expression[] = [this.parseAdditive()];
    while (!this.isAtEnd()) {
      const next = this.peek()!;
      if (next.kind === 'RAW' && next.token.kind === 'COMMA') {
        const comma = this.advance();
        const afterComma = this.peek();
        if (afterComma && afterComma.kind === 'EXPR_PHRASE' && afterComma.phraseKind === 'OP_AND') {
          this.advance();
        }
        if (this.isAtEnd()) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            trailingCommaMessage,
            comma.span,
            suggestion,
            this.rawText
          );
        }
        items.push(this.parseAdditive());
        continue;
      }
      break;
    }
    return items;
  }

  private startsIndexedItemAccess(): boolean {
    const first = this.peek(0);
    if (!first || first.kind !== 'RAW' || first.token.kind !== 'WORD') return false;

    let indexStart = 1;
    if (first.token.lower === 'the') {
      const second = this.peek(1);
      if (!second || second.kind !== 'RAW' || second.token.kind !== 'WORD' || second.token.lower !== 'item') {
        return false;
      }
      indexStart = 2;
    } else if (first.token.lower !== 'item') {
      return false;
    }

    return this.findItemOfDelimiter(this.pos + indexStart) !== -1;
  }

  private findItemOfDelimiter(fromIndex: number): number {
    let parenDepth = 0;
    let bracketDepth = 0;
    let sawTokenInIndex = false;

    for (let i = fromIndex; i < this.tokens.length; i++) {
      const nt = this.tokens[i]!;
      if (nt.kind === 'RAW') {
        if (nt.token.kind === 'LPAREN') parenDepth += 1;
        else if (nt.token.kind === 'RPAREN') {
          if (parenDepth === 0) return -1;
          parenDepth -= 1;
        } else if (nt.token.kind === 'LBRACKET') bracketDepth += 1;
        else if (nt.token.kind === 'RBRACKET') {
          if (bracketDepth === 0) return -1;
          bracketDepth -= 1;
        } else if (parenDepth === 0 && bracketDepth === 0) {
          if (nt.token.kind === 'COMMA') return -1;
          if (
            nt.token.kind === 'WORD' &&
            (nt.token.lower === 'of' || nt.token.lower === 'in')
          ) {
            return sawTokenInIndex ? i : -1;
          }
          if (
            nt.token.kind === 'EQ_EQ' ||
            nt.token.kind === 'BANG_EQ' ||
            nt.token.kind === 'GT' ||
            nt.token.kind === 'LT' ||
            nt.token.kind === 'GTE' ||
            nt.token.kind === 'LTE'
          ) {
            return -1;
          }
        }
      } else if (nt.kind === 'EXPR_PHRASE' && parenDepth === 0 && bracketDepth === 0) {
        if (
          nt.phraseKind === 'OP_EQ' ||
          nt.phraseKind === 'OP_NEQ' ||
          nt.phraseKind === 'OP_GT' ||
          nt.phraseKind === 'OP_LT' ||
          nt.phraseKind === 'OP_GTE' ||
          nt.phraseKind === 'OP_LTE' ||
          nt.phraseKind === 'OP_CONTAINS' ||
          nt.phraseKind === 'OP_AND' ||
          nt.phraseKind === 'OP_OR'
        ) {
          return -1;
        }
      }
      sawTokenInIndex = true;
    }
    return -1;
  }

  private parseIndexedItemAccess(): Expression {
    const startTok = this.advance();
    if (startTok.kind === 'RAW' && startTok.token.lower === 'the') {
      this.advance(); // consume 'item'
    }

    const ofIdx = this.findItemOfDelimiter(this.pos);
    const indexTokens = this.tokens.slice(this.pos, ofIdx);
    this.pos = ofIdx;
    this.advance(); // consume 'of' or 'in'

    const indexParser = new ExpressionParser(indexTokens, this.rawText);
    const indexExpr = indexParser.parseExpression();
    indexParser.expectEnd();

    const list = this.parseTargetExpr(startTok.span);
    return {
      kind: 'ListAccessExpr',
      list,
      mode: 'index',
      index: indexExpr,
      span: mergeSpans(startTok.span, list.span)
    };
  }

  private parseTargetExpr(fallbackSpan: SourceSpan): Expression {
    if (this.isAtEnd()) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Expected a list or text expression.',
        fallbackSpan,
        "Provide a variable name or list (for example: 'the first item of fruits').",
        this.rawText
      );
    }

    const next = this.peek()!;
    if (
      (next.kind === 'RAW' &&
        (next.token.kind === 'LPAREN' ||
          next.token.kind === 'LBRACKET' ||
          next.token.kind === 'STRING')) ||
      (next.kind === 'EXPR_PHRASE' &&
        (next.phraseKind === 'FIRST_ITEM' ||
          next.phraseKind === 'LAST_ITEM' ||
          next.phraseKind === 'EMPTY_LIST' ||
          next.phraseKind === 'LIST_OF' ||
          next.phraseKind === 'CALL_EXPR'))
    ) {
      return this.parsePrimary();
    }

    if (next.kind === 'RAW' && next.token.kind === 'WORD' && this.startsIndexedItemAccess()) {
      return this.parseIndexedItemAccess();
    }

    if (next.kind === 'RAW' && next.token.kind === 'WORD') {
      return this.parseIdentifierExpr();
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-010',
      'Expected a list or variable name.',
      next.span,
      'Provide a variable name or parenthesized list expression.',
      this.rawText
    );
  }

  private parseCallExpr(): CallExpr {
    const startTok = this.advance();
    const nameWords: Token[] = [];

    while (!this.isAtEnd()) {
      const nt = this.peek()!;
      if (nt.kind !== 'RAW' || nt.token.kind !== 'WORD') {
        break;
      }
      if (nt.token.lower === 'with') {
        break;
      }
      if (RESERVED_KEYWORDS.has(nt.token.lower)) {
        break;
      }
      this.advance();
      nameWords.push(nt.token);
    }

    if (nameWords.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        'Expected a function name after call phrase.',
        startTok.span,
        "Write 'run <function name>' or 'the result of running <function name> with <args>'.",
        this.rawText
      );
    }

    const callee = nameWords.map((w) => w.lexeme).join(' ');
    const calleeSpan = mergeSpans(
      nameWords[0]!.span,
      nameWords[nameWords.length - 1]!.span
    );

    let args: Expression[] = [];
    const maybeWith = this.peek();
    if (
      maybeWith &&
      maybeWith.kind === 'RAW' &&
      maybeWith.token.kind === 'WORD' &&
      maybeWith.token.lower === 'with'
    ) {
      const withTok = this.advance();
      if (this.isAtEnd()) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected arguments after 'with' when calling '${callee}'.`,
          withTok.span,
          `Provide arguments (for example: 'run ${callee} with 1, 2').`,
          this.rawText
        );
      }
      args = this.parseAdditiveCommaList(
        'Expected an expression after comma.',
        'Remove the trailing comma or add the missing argument.'
      );
    }

    const endSpan = args.length > 0 ? args[args.length - 1]!.span : calleeSpan;
    return {
      kind: 'CallExpr',
      callee,
      calleeSpan,
      args,
      span: mergeSpans(startTok.span, endSpan)
    };
  }

  private parseIdentifierExpr(): Expression {
    const words: Token[] = [];
    while (!this.isAtEnd()) {
      const nt = this.peek()!;
      if (nt.kind !== 'RAW' || nt.token.kind !== 'WORD') {
        break;
      }
      if (RESERVED_KEYWORDS.has(nt.token.lower)) {
        if (words.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-007',
            `Unexpected reserved keyword '${nt.token.lexeme}' in expression.`,
            nt.span,
            'Use a variable name or valid expression here.',
            this.rawText
          );
        }
        break;
      }
      this.advance();
      words.push(nt.token);
    }

    if (words.length === 0) {
      const cur = this.peek()!;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Expected an identifier.',
        cur.span,
        undefined,
        this.rawText
      );
    }

    return {
      kind: 'IdentifierExpr',
      name: words.map((w) => w.lexeme).join(' '),
      span: mergeSpans(words[0]!.span, words[words.length - 1]!.span)
    };
  }

  private matchPhrase(kind: ExpressionPhraseKind): boolean {
    const next = this.peek();
    if (next && next.kind === 'EXPR_PHRASE' && next.phraseKind === kind) {
      this.advance();
      return true;
    }
    return false;
  }
}
