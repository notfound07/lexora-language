import type {
  BinaryOperator,
  CallArgument,
  CallExpr,
  CastTargetType,
  DictionaryEntry,
  Expression,
  FunctionParameter,
  IfBranch,
  ImportStatement,
  InterpolationAstPart,
  PossessiveSegment,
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

const BLOCK_CLOSER_INTENTS: ReadonlySet<StatementIntent> = new Set([
  'WHEN', 'END_MATCH',
  'ELSE_IF',
  'ELSE',
  'END_IF',
  'END_REPEAT',
  'END_FOR',
  'END_WHILE',
  'END_UNTIL',
  'END_FUNC',
  'END_BLOCK'
]);

function normalizedTokenText(nt: NormalizedToken): string {
  switch (nt.kind) {
    case 'RAW':
      return nt.token.lexeme;
    case 'EXPR_PHRASE':
      return nt.canonical;
    case 'INTERPOLATED_STRING':
      return nt.rawLexeme;
  }
}

// Parentheses request an ordinary, checked expression even for a single name.
function allowBareText(value: Expression, first: NormalizedToken): Expression {
  return value.kind === 'IdentifierExpr' && first.kind === 'RAW' && first.token.kind === 'WORD'
    ? { kind: 'UnquotedValueExpr', leadingName: value.name, text: value.name, expression: value, span: value.span }
    : value;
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
    if (BLOCK_CLOSER_INTENTS.has(line.intent)) {
      throw new LexoraSyntaxError(
        'LEX-SYN-008',
        `Unexpected '${line.rawText.trim()}' with no matching opening block.`,
        line.headerSpan,
        this.suggestionForUnexpectedCloser(line.intent),
        line.rawText
      );
    }
    return this.parseStatement();
  }

  private parseBlock(stop: BlockStopCondition): { statements: Statement[]; closingLine: NormalizedLine } {
    const statements: Statement[] = [];

    while (!this.isAtEnd()) {
      const next = this.peekLine()!;
      if (stop.stopIntents.has(next.intent)) {
        return { statements, closingLine: this.advanceLine() };
      }

      if (BLOCK_CLOSER_INTENTS.has(next.intent)) {
        throw new LexoraSyntaxError(
          'LEX-SYN-008',
          `Expected '${stop.expectedCloser}' to close '${stop.openingKind}' from line ${stop.openingLine}, but found '${next.rawText.trim()}'.`,
          next.headerSpan,
          `Close the '${stop.openingKind}' block with '${stop.expectedCloser}' (or 'End') first.`,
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
      `Add '${stop.expectedCloser}' (or 'End') before the end of the file.`
    );
  }

  private parseStatement(): Statement {
    const line = this.advanceLine();

    switch (line.intent) {
      case 'OUTPUT':
        return this.parseOutputStatement(line);
      case 'CONSTANT':
      case 'DECLARE_VAR':
        return this.parseVarDeclaration(line, 'as');
      case 'DECLARE_VAR_LET':
        return this.parseVarDeclaration(line, 'be');
      case 'SHORT_BINDING':
        return this.parseShortBinding(line);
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
      case 'MATCH':
        return this.parseMatch(line);
      case 'FOR_RANGE':
        return this.parseForEachStatement(line);
      case 'IF_START':
        return this.parseIfStatement(line);
      case 'REPEAT_START':
        return this.parseRepeatStatement(line);
      case 'FOR_EACH_START':
        return this.parseForEachStatement(line);
      case 'WHILE_START':
        return this.parseConditionLoopStatement(
          line,
          'WhileStatement',
          'While',
          'END_WHILE',
          'End while'
        );
      case 'UNTIL_START':
        return this.parseConditionLoopStatement(
          line,
          'UntilStatement',
          'Until',
          'END_UNTIL',
          'End until'
        );
      case 'FUNC_DECL':
        return this.parseFunctionDeclaration(line);
      case 'IMPORT':
        return this.parseImportStatement(line);
      case 'BREAK':
        this.assertNoTrailingTokens(line, 'Break');
        return { kind: 'BreakStatement', span: line.headerSpan };
      case 'CONTINUE':
        this.assertNoTrailingTokens(line, 'Continue');
        return { kind: 'ContinueStatement', span: line.headerSpan };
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
      case 'END_WHILE':
        return "Place 'End while' (or 'End') at the end of a 'While <condition>' loop.";
      case 'END_UNTIL':
        return "Place 'End until' (or 'End') at the end of an 'Until <condition>' loop.";
      case 'END_FUNC':
        return "Place 'End function' at the end of a 'Create a function called ...' block.";
      case 'END_BLOCK':
        return "Place 'End' to close an open block ('If', 'Repeat', 'For each', 'While', 'Until', or a function).";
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
        this.lineTextAt(line, line.headerSpan)
      );
    }
    const expr = this.parseFlexibleValue(line.tokens, line);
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
        this.lineTextAt(line, line.headerSpan)
      );
    }

    const nameTokens = line.tokens.slice(0, delimIdx);
    const exprTokens = line.tokens.slice(delimIdx + 1);
    const segments = this.parsePossessiveSegmentsSlice(
      nameTokens,
      line.headerSpan,
      line,
      'variable',
      true
    );
    const name = segments.length===1 ? segments[0]!.name : segments.map((seg) => seg.name).join("'s ");
    const nameSpan = segments.length===1 ? segments[0]!.span : mergeSpans(segments[0]!.span, segments[segments.length - 1]!.span);

    if (exprTokens.length === 0) {
      const delimSpan = line.tokens[delimIdx]!.span;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected an initial value after '${keyword}' for variable '${name}'.`,
        delimSpan,
        `Provide a value (for example: 'Remember ${name} as 0').`,
        this.lineTextAt(line, delimSpan)
      );
    }

    const initializer = this.parseFlexibleValue(exprTokens, line);
    return {
      kind: 'VarDeclarationStatement',
      name,
      nameSpan,
      initializer,
      ...(line.intent === 'CONSTANT' ? {constant: true} : {}),
      span: mergeSpans(line.headerSpan, initializer.span),
      ...(segments.length > 1 ? { possessiveSegments: segments } : {})
    };
  }

  private parseShortBinding(line: NormalizedLine): Statement {
    const separator = line.tokens.findIndex((t) =>
      t.kind === 'RAW' && (t.token.kind === 'EQUALS' || t.token.lower === 'is')
    );
    const { name, span: nameSpan } = this.parseIdentifierSlice(
      line.tokens.slice(0, separator), line.headerSpan, line, 'variable'
    );
    const rhs = line.tokens.slice(separator + 1);
    if (rhs.length === 0) {
      const delimiter = line.tokens[separator]!;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected a value after '${this.tokenText(delimiter)}' for '${name}'.`,
        delimiter.span,
        `Try '${name} is "Aman"' or '${name} = 25'.`,
        this.lineTextAt(line, delimiter.span)
      );
    }

    const value = this.parseFlexibleValue(rhs, line);
    return {
      kind: 'ShortBindingStatement',
      name,
      nameSpan,
      value,
      span: mergeSpans(nameSpan, value.span)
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
        this.lineTextAt(line, line.headerSpan)
      );
    }

    const targetTokens = line.tokens.slice(0, delimIdx);
    const exprTokens = line.tokens.slice(delimIdx + 1);
    const segments = this.parsePossessiveSegmentsSlice(
      targetTokens,
      line.headerSpan,
      line,
      'variable',
      true
    );
    const name = segments.map((seg) => seg.name).join("'s ");
    const nameSpan = mergeSpans(segments[0]!.span, segments[segments.length - 1]!.span);

    if (exprTokens.length === 0) {
      const delimSpan = line.tokens[delimIdx]!.span;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected a new value after 'to' for '${name}'.`,
        delimSpan,
        `Provide a value (for example: 'Set ${name} to 10').`,
        this.lineTextAt(line, delimSpan)
      );
    }

    const value = this.parseFlexibleValue(exprTokens, line);
    if (segments.length > 1) {
      return {
        kind: 'PropertyAssignmentStatement',
        segments,
        value,
        span: mergeSpans(line.headerSpan, value.span)
      };
    }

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
        this.lineTextAt(line, line.headerSpan)
      );
    }

    const valueTokens = line.tokens.slice(0, delimIdx);
    const targetTokens = line.tokens.slice(delimIdx + 1);
    const delimSpan = line.tokens[delimIdx]!.span;
    if (valueTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a value before 'to'.",
        delimSpan,
        "Write 'Add 5 to my age'.",
        this.lineTextAt(line, delimSpan)
      );
    }

    const value = this.parseFlexibleValue(valueTokens, line);
    const { name: target, span: targetSpan } = this.parseIdentifierSlice(
      targetTokens,
      delimSpan,
      line,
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
        this.lineTextAt(line, line.headerSpan)
      );
    }

    const targetTokens = line.tokens.slice(0, delimIdx);
    const operandTokens = line.tokens.slice(delimIdx + 1);
    const { name: target, span: targetSpan } = this.parseIdentifierSlice(
      targetTokens,
      line.headerSpan,
      line,
      'variable'
    );

    if (operandTokens.length === 0) {
      const delimSpan = line.tokens[delimIdx]!.span;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected an amount after 'by' for '${target}'.`,
        delimSpan,
        `Provide a numeric expression after 'by'.`,
        this.lineTextAt(line, delimSpan)
      );
    }

    const operand = this.parseFullExpression(operandTokens, line);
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
        this.lineTextAt(line, line.headerSpan)
      );
    }

    const operandTokens = line.tokens.slice(0, delimIdx);
    const targetTokens = line.tokens.slice(delimIdx + 1);
    const delimSpan = line.tokens[delimIdx]!.span;
    if (operandTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a numeric expression before 'from'.",
        delimSpan,
        "Write 'Subtract 3 from my age'.",
        this.lineTextAt(line, delimSpan)
      );
    }

    const operand = this.parseFullExpression(operandTokens, line);
    const { name: target, span: targetSpan } = this.parseIdentifierSlice(
      targetTokens,
      delimSpan,
      line,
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

  private parseMatch(line: NormalizedLine): Statement {
    if (!line.tokens.length || this.peekLine()?.intent !== 'WHEN') {
      throw new LexoraSyntaxError('LEX-SYN-006','Match needs a value followed by at least one When.',line.headerSpan);
    }
    const subject = this.parseFullExpression(line.tokens, line);
    const branches: IfBranch[] = [];
    let cursor = this.advanceLine();
    const block = (allowCases: boolean) => this.parseBlock({
      stopIntents: new Set<StatementIntent>(allowCases ? ['WHEN','ELSE','END_BLOCK','END_MATCH'] : ['END_BLOCK','END_MATCH']),
      openingKind: 'Match', openingLine: line.lineNumber, expectedCloser: 'End match'
    });
    while (cursor.intent === 'WHEN') {
      if (!cursor.tokens.length) throw new LexoraSyntaxError('LEX-SYN-010','When needs a value.',cursor.headerSpan);
      const condition = this.parseFlexibleValue(cursor.tokens,cursor);
      const branch = block(true);
      branches.push({condition, body: branch.statements, span: cursor.headerSpan});
      cursor = branch.closingLine;
    }
    let elseBranch: Statement[] | undefined;
    if (cursor.intent === 'ELSE') {
      this.assertNoTrailingTokens(cursor,'Otherwise');
      const fallback = block(false);
      elseBranch = fallback.statements;
      cursor = fallback.closingLine;
    }
    this.assertNoTrailingTokens(cursor,'End match');
    return {kind:'IfStatement',subject,branches,elseBranch,span:mergeSpans(line.headerSpan,cursor.headerSpan)};
  }

  private parseIfStatement(ifLine: NormalizedLine): Statement {
    if (ifLine.tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a condition after 'If'.",
        ifLine.headerSpan,
        "Write 'If my age is at least 18'.",
        this.lineTextAt(ifLine, ifLine.headerSpan)
      );
    }

    const branches: IfBranch[] = [];
    let currentHeader = ifLine;
    let currentCondition = this.parseFullExpression(ifLine.tokens, ifLine);
    let elseBranch: Statement[] | undefined;
    let finalCloser: NormalizedLine;

    while (true) {
      const { statements, closingLine } = this.parseBlock({
        stopIntents: new Set<StatementIntent>(['ELSE_IF', 'ELSE', 'END_IF', 'END_BLOCK']),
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
            this.lineTextAt(closingLine, closingLine.headerSpan)
          );
        }
        currentHeader = closingLine;
        currentCondition = this.parseFullExpression(closingLine.tokens, closingLine);
        continue;
      }

      if (closingLine.intent === 'ELSE') {
        this.assertNoTrailingTokens(closingLine, 'Otherwise');
        const elseResult = this.parseBlock({
          stopIntents: new Set<StatementIntent>(['END_IF', 'END_BLOCK']),
          openingKind: 'Otherwise',
          openingLine: closingLine.lineNumber,
          expectedCloser: 'End if'
        });
        elseBranch = elseResult.statements;
        finalCloser = elseResult.closingLine;
        this.assertNoTrailingTokens(
          finalCloser,
          finalCloser.intent === 'END_BLOCK' ? 'End' : 'End if'
        );
        break;
      }

      // END_IF or END_BLOCK
      finalCloser = closingLine;
      this.assertNoTrailingTokens(
        finalCloser,
        finalCloser.intent === 'END_BLOCK' ? 'End' : 'End if'
      );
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
        this.lineTextAt(repeatLine, repeatLine.headerSpan)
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
        this.lineTextAt(repeatLine, last.span)
      );
    }

    const countTokens = repeatLine.tokens.slice(0, -1);
    if (countTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a repeat count before 'times'.",
        last.span,
        "Write 'Repeat 5 times'.",
        this.lineTextAt(repeatLine, last.span)
      );
    }

    const count = this.parseFullExpression(countTokens, repeatLine);
    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>(['END_REPEAT', 'END_BLOCK']),
      openingKind: 'Repeat',
      openingLine: repeatLine.lineNumber,
      expectedCloser: 'End repeat'
    });
    this.assertNoTrailingTokens(
      closingLine,
      closingLine.intent === 'END_BLOCK' ? 'End' : 'End repeat'
    );

    return {
      kind: 'RepeatStatement',
      count,
      body: statements,
      span: mergeSpans(repeatLine.headerSpan, closingLine.headerSpan)
    };
  }

  private parseForEachStatement(forLine: NormalizedLine): Statement {
    const from = this.findRawWord(forLine.tokens, 'from');
    const inIdx = from >= 0 ? from : this.findRawWord(forLine.tokens, 'in');
    if (inIdx === -1) {
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'in <list>' in 'For each' loop.",
        forLine.headerSpan,
        "Write 'For each item in fruits'.",
        this.lineTextAt(forLine, forLine.headerSpan)
      );
    }

    const itemTokens = forLine.tokens.slice(0, inIdx);
    const iterTokens = forLine.tokens.slice(inIdx + 1);

    const { name: itemName, span: itemSpan } = this.parseIdentifierSlice(
      itemTokens,
      forLine.headerSpan,
      forLine,
      'loop variable'
    );

    if (iterTokens.length === 0) {
      const inSpan = forLine.tokens[inIdx]!.span;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a list expression after 'in'.",
        inSpan,
        `Write 'For each ${itemName} in my list'.`,
        this.lineTextAt(forLine, inSpan)
      );
    }

    const parse = (parts: readonly NormalizedToken[]) => {
      if (!parts.length) throw new LexoraSyntaxError('LEX-SYN-010', 'Expected a value in the loop header.', forLine.headerSpan);
      return this.parseFullExpression(parts,forLine);
    };
    const to = this.findRawWord(iterTokens,'to');
    const step = this.findRawWord(iterTokens,'step');
    if (from >= 0 && (to < 1 || (step >= 0 && step <= to))) {
      throw new LexoraSyntaxError('LEX-SYN-006','Use For number from 1 to 5 step 2.',forLine.headerSpan);
    }
    const reverse = from < 0 && iterTokens.length > 1 && this.findRawWord(iterTokens,'reversed') === 0;
    const iterable = parse(from >= 0 ? iterTokens.slice(0,to) : reverse ? iterTokens.slice(1) : iterTokens);
    const range = from < 0 ? undefined : {
      end: parse(iterTokens.slice(to+1, step < 0 ? undefined : step)),
      ...(step >= 0 ? {step: parse(iterTokens.slice(step+1))} : {})
    };
    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>(['END_FOR', 'END_BLOCK']),
      openingKind: 'For each',
      openingLine: forLine.lineNumber,
      expectedCloser: 'End for'
    });
    this.assertNoTrailingTokens(
      closingLine,
      closingLine.intent === 'END_BLOCK' ? 'End' : 'End for'
    );

    return {
      kind: 'ForEachStatement',
      itemName,
      itemSpan,
      iterable,
      ...(range ? {range} : {}),
      ...(reverse ? {reverse} : {}),
      body: statements,
      span: mergeSpans(forLine.headerSpan, closingLine.headerSpan)
    };
  }

  private parseConditionLoopStatement(
    loopLine: NormalizedLine,
    kind: 'WhileStatement' | 'UntilStatement',
    openingKind: string,
    endIntent: 'END_WHILE' | 'END_UNTIL',
    expectedCloser: string
  ): Statement {
    if (loopLine.tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected a condition after '${openingKind}'.`,
        loopLine.headerSpan,
        `Write '${openingKind} the counter is less than 10'.`,
        this.lineTextAt(loopLine, loopLine.headerSpan)
      );
    }

    const condition = this.parseFullExpression(loopLine.tokens, loopLine);
    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>([endIntent, 'END_BLOCK']),
      openingKind,
      openingLine: loopLine.lineNumber,
      expectedCloser
    });
    this.assertNoTrailingTokens(
      closingLine,
      closingLine.intent === 'END_BLOCK' ? 'End' : expectedCloser
    );

    return {
      kind,
      condition,
      body: statements,
      span: mergeSpans(loopLine.headerSpan, closingLine.headerSpan)
    };
  }

  private parseFunctionDeclaration(funcLine: NormalizedLine): Statement {
    const tokens = funcLine.tokens;
    const opener = this.findParameterOpener(tokens, funcLine);

    const nameTokens = opener ? tokens.slice(0, opener.openerIndex) : tokens;
    const { name, span: nameSpan } = this.parseIdentifierSlice(
      nameTokens,
      funcLine.headerSpan,
      funcLine,
      'function'
    );

    const params: FunctionParameter[] = [];
    if (opener) {
      const paramTokens = tokens.slice(opener.paramStartIndex);
      if (paramTokens.length === 0) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected parameter names after '${opener.label}'.`,
          opener.span,
          `Write '${opener.label} name' or omit '${opener.label}' if the function takes no inputs.`,
          this.lineTextAt(funcLine, opener.span)
        );
      }

      const parsedParams = this.parseParameterList(paramTokens, funcLine);
      params.push(...parsedParams);
    }

    const { statements, closingLine } = this.parseBlock({
      stopIntents: new Set<StatementIntent>(['END_FUNC', 'END_BLOCK']),
      openingKind: 'Function',
      openingLine: funcLine.lineNumber,
      expectedCloser: 'End function'
    });
    this.assertNoTrailingTokens(
      closingLine,
      closingLine.intent === 'END_BLOCK' ? 'End' : 'End function'
    );

    return {
      kind: 'FunctionDeclaration',
      name,
      nameSpan,
      params,
      body: statements,
      span: mergeSpans(funcLine.headerSpan, closingLine.headerSpan)
    };
  }

  private findParameterOpener(
    tokens: readonly NormalizedToken[],
    line: NormalizedLine
  ): { openerIndex: number; paramStartIndex: number; label: string; span: SourceSpan } | undefined {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i]!;
      if (a.kind !== 'RAW') {
        continue;
      }
      if (a.token.kind === 'LPAREN') parenDepth += 1;
      else if (a.token.kind === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
      else if (a.token.kind === 'LBRACKET') bracketDepth += 1;
      else if (a.token.kind === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (a.token.kind === 'LBRACE') braceDepth += 1;
      else if (a.token.kind === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
      else if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && a.token.kind === 'WORD') {
        if (a.token.lower === 'that') {
          const b = tokens[i + 1];
          if (!b) {
            throw new LexoraSyntaxError(
              'LEX-SYN-006',
              "Incomplete 'that' clause in function declaration.",
              a.span,
              "Write 'that accepts <parameters>' or omit 'that' if the function takes no inputs.",
              this.lineTextAt(line, a.span)
            );
          }
          if (b.kind === 'RAW' && b.token.kind === 'WORD' && b.token.lower === 'accepts') {
            return {
              openerIndex: i,
              paramStartIndex: i + 2,
              label: 'that accepts',
              span: mergeSpans(a.span, b.span)
            };
          }
          const errSpan = mergeSpans(a.span, b.span);
          throw new LexoraSyntaxError(
            'LEX-SYN-006',
            `Unexpected 'that ${this.tokenText(b)}' in function declaration.`,
            errSpan,
            "Use 'that accepts <parameters>' to declare function inputs.",
            this.lineTextAt(line, errSpan)
          );
        }

        if (a.token.lower === 'with') {
          return {
            openerIndex: i,
            paramStartIndex: i + 1,
            label: 'with',
            span: a.span
          };
        }
      }
    }
    return undefined;
  }

  private parseParameterList(
    tokens: readonly NormalizedToken[],
    line: NormalizedLine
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
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;
    let sawEqualsInGroup = false;

    for (let i = 0; i < tokens.length; i++) {
      const nt = tokens[i]!;
      if (nt.kind === 'RAW') {
        const k = nt.token.kind;
        if (k === 'LPAREN') parenDepth += 1;
        else if (k === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
        else if (k === 'LBRACKET') bracketDepth += 1;
        else if (k === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
        else if (k === 'LBRACE') braceDepth += 1;
        else if (k === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
      }

      const atTop = parenDepth === 0 && bracketDepth === 0 && braceDepth === 0;
      if (atTop && nt.kind === 'RAW' && nt.token.kind === 'COMMA') {
        if (groups[groups.length - 1]!.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            'Unexpected comma in parameter list.',
            nt.span,
            'Separate parameter names cleanly (for example: \'that accepts a, b, and c\').',
            this.lineTextAt(line, nt.span)
          );
        }
        groups.push([]);
        sawEqualsInGroup = false;
        // Skip optional Oxford 'and' right after comma
        const next = tokens[i + 1];
        if (next && this.isNormalizedAndWord(next)) {
          i += 1;
        }
        continue;
      }

      if (
        atTop &&
        this.isNormalizedAndWord(nt) &&
        (!sawEqualsInGroup || this.nextNormalizedParamSegmentHasEquals(tokens, i + 1))
      ) {
        if (groups[groups.length - 1]!.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            "Unexpected 'and' in parameter list.",
            nt.span,
            "Write 'that accepts a and b'.",
            this.lineTextAt(line, nt.span)
          );
        }
        groups.push([]);
        sawEqualsInGroup = false;
        continue;
      }

      if (atTop && nt.kind === 'RAW' && nt.token.kind === 'EQUALS') {
        sawEqualsInGroup = true;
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
        this.lineTextAt(line, lastTok.span)
      );
    }

    return groups.map((group) => this.parseSingleParameter(group, line));
  }

  private parseSingleParameter(
    group: readonly NormalizedToken[],
    line: NormalizedLine
  ): FunctionParameter {
    const eqIdx = group.findIndex((nt) => nt.kind === 'RAW' && nt.token.kind === 'EQUALS');
    if (eqIdx === -1) {
      if (group.length>1 && this.findRawWord(group,'remaining')===0) {
        return {...this.parseIdentifierSlice(group.slice(1),group[0]!.span,line,'parameter'),rest:true};
      }
      return this.parseIdentifierSlice(group, group[0]!.span, line, 'parameter');
    }

    const eqToken = group[eqIdx]!;
    const nameTokens = group.slice(0, eqIdx);
    if (nameTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        "Expected a parameter name before '='.",
        eqToken.span,
        "Write '<parameter> = <default>' (for example: 'greeting = \"Hello\"').",
        this.lineTextAt(line, eqToken.span)
      );
    }

    const { name, span: nameSpan } = this.parseIdentifierSlice(
      nameTokens,
      eqToken.span,
      line,
      'parameter'
    );

    const defaultTokens = group.slice(eqIdx + 1);
    if (defaultTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected a default value expression after '=' for parameter '${name}'.`,
        eqToken.span,
        `Provide a default expression (for example: '${name} = 0' or '${name} = "value"').`,
        this.lineTextAt(line, eqToken.span)
      );
    }

    const defaultValue = this.parseFullExpression(defaultTokens, line);
    return {
      name,
      span: mergeSpans(nameSpan, defaultValue.span),
      defaultValue
    };
  }

  private isNormalizedAndWord(nt: NormalizedToken): boolean {
    return (
      (nt.kind === 'RAW' && nt.token.kind === 'WORD' && nt.token.lower === 'and') ||
      (nt.kind === 'EXPR_PHRASE' && nt.phraseKind === 'OP_AND')
    );
  }

  private nextNormalizedParamSegmentHasEquals(
    tokens: readonly NormalizedToken[],
    startIndex: number
  ): boolean {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = startIndex; i < tokens.length; i++) {
      const nt = tokens[i]!;
      if (nt.kind === 'RAW') {
        const k = nt.token.kind;
        if (k === 'LPAREN') parenDepth += 1;
        else if (k === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
        else if (k === 'LBRACKET') bracketDepth += 1;
        else if (k === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
        else if (k === 'LBRACE') braceDepth += 1;
        else if (k === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
        else if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
          if (k === 'EQUALS') {
            return true;
          }
          if (k === 'COMMA') {
            return false;
          }
        }
      }
      if (
        parenDepth === 0 &&
        bracketDepth === 0 &&
        braceDepth === 0 &&
        this.isNormalizedAndWord(nt)
      ) {
        return false;
      }
    }

    return false;
  }

  private parseImportStatement(line: NormalizedLine): ImportStatement {
    if (line.tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a module name and path after 'Import'.",
        line.headerSpan,
        'Write \'Import math from "math.lex"\'.',
        this.lineTextAt(line, line.headerSpan)
      );
    }

    const fromIdx = this.findRawWord(line.tokens, 'from');
    if (fromIdx === -1) {
      const errSpan = line.tokens[line.tokens.length - 1]!.span;
      throw new LexoraSyntaxError(
        'LEX-SYN-006',
        "Expected 'from \"<path>.lex\"' in 'Import' statement.",
        errSpan,
        'Write \'Import math from "math.lex"\'.',
        this.lineTextAt(line, errSpan)
      );
    }

    const aliasTokens = line.tokens.slice(0, fromIdx);
    const { name: alias, span: aliasSpan } = this.parseIdentifierSlice(
      aliasTokens,
      line.headerSpan,
      line,
      'module'
    );

    const pathTokens = line.tokens.slice(fromIdx + 1);
    const fromSpan = line.tokens[fromIdx]!.span;
    if (pathTokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a quoted relative module path after 'from'.",
        fromSpan,
        `Write 'Import ${alias} from "${alias}.lex"'.`,
        this.lineTextAt(line, fromSpan)
      );
    }

    const pathTok = pathTokens[0]!;
    if (
      pathTok.kind === 'INTERPOLATED_STRING' ||
      (pathTok.kind === 'RAW' &&
        pathTok.token.kind === 'STRING' &&
        pathTok.token.interpolationParts !== undefined)
    ) {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Module import paths must be plain quoted string literals without interpolation.',
        pathTok.span,
        `Use a constant relative string path (for example: 'Import ${alias} from "math.lex"').`,
        this.lineTextAt(line, pathTok.span)
      );
    }

    if (pathTok.kind !== 'RAW' || pathTok.token.kind !== 'STRING') {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Module path after 'from' must be a quoted string.",
        pathTok.span,
        `Wrap the path in quotes (for example: 'Import ${alias} from "${alias}.lex"').`,
        this.lineTextAt(line, pathTok.span)
      );
    }

    if (pathTokens.length > 1) {
      const extra = pathTokens[1]!;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Unexpected '${this.tokenText(extra)}' after module path in 'Import' statement.`,
        extra.span,
        `Remove '${this.tokenText(extra)}' after the module string.`,
        this.lineTextAt(line, extra.span)
      );
    }

    return {
      kind: 'ImportStatement',
      alias,
      aliasSpan,
      modulePath: pathTok.token.stringValue ?? '',
      pathSpan: pathTok.span,
      span: mergeSpans(line.headerSpan, pathTok.span)
    };
  }

  private parseCallStatement(line: NormalizedLine): Statement {
    const withIdx = this.findRawWord(line.tokens, 'with');
    const nameTokens = withIdx === -1 ? line.tokens : line.tokens.slice(0, withIdx);

    if (withIdx === -1 && nameTokens.length >= 2) {
      const firstWord = nameTokens[0]!;
      if (firstWord.kind === 'RAW' && firstWord.token.kind === 'WORD') {
        const nonWordIdx = nameTokens.findIndex(
          (nt) =>
            nt.kind !== 'RAW' ||
            (nt.token.kind !== 'WORD' && nt.token.kind !== 'POSSESSIVE_S')
        );
        if (nonWordIdx > 0) {
          const fnPrefix = nameTokens
            .slice(0, nonWordIdx)
            .map(normalizedTokenText)
            .join(' ')
            .replace(/ 's /g, "'s ");
          const badSpan = nameTokens[nonWordIdx]!.span;
          throw new LexoraSyntaxError(
            'LEX-SYN-006',
            `Expected 'with' before arguments when calling '${fnPrefix}'.`,
            badSpan,
            `Write 'Run ${fnPrefix} with ...' to pass arguments.`,
            this.lineTextAt(line, badSpan)
          );
        }
      }
    }

    const segments = this.parsePossessiveSegmentsSlice(
      nameTokens,
      line.headerSpan,
      line,
      'function',
      true
    );
    if (segments.length > 2) {
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        "Qualified module calls only support '<module>'s <function>'.",
        segments[2]!.span,
        `Write 'Run ${segments[0]!.name}\'s ${segments[1]!.name}' to call an exported function.`,
        this.lineTextAt(line, segments[2]!.span)
      );
    }

    const moduleAlias = segments.length === 2 ? segments[0]!.name : undefined;
    const moduleSpan = segments.length === 2 ? segments[0]!.span : undefined;
    const callee = segments.length === 2 ? segments[1]!.name : segments[0]!.name;
    const memberSpan = segments.length === 2 ? segments[1]!.span : undefined;
    const calleeSpan =
      segments.length === 2
        ? mergeSpans(segments[0]!.span, segments[1]!.span)
        : segments[0]!.span;

    let args: CallArgument[] = [];
    if (withIdx !== -1) {
      const argTokens = line.tokens.slice(withIdx + 1);
      if (argTokens.length === 0) {
        const withSpan = line.tokens[withIdx]!.span;
        const callLabel = moduleAlias ? `${moduleAlias}'s ${callee}` : callee;
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected arguments after 'with' when calling '${callLabel}'.`,
          withSpan,
          `Provide arguments (for example: 'Run ${callLabel} with 1, 2') or omit 'with'.`,
          this.lineTextAt(line, withSpan)
        );
      }
      args = this.parseFullCallArgList(argTokens, line);
    }

    const endSpan =
      args.length > 0 ? args[args.length - 1]!.span : calleeSpan;
    return {
      kind: 'CallStatement',
      ...(moduleAlias !== undefined ? { moduleAlias, moduleSpan, memberSpan } : {}),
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

    const value = this.parseFlexibleValue(line.tokens, line);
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
        this.lineTextAt(line, extra.span)
      );
    }
  }

  private findRawWord(tokens: readonly NormalizedToken[], lowerWord: string): number {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const nt = tokens[i]!;
      if (nt.kind === 'RAW') {
        if (nt.token.kind === 'LPAREN') parenDepth += 1;
        else if (nt.token.kind === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
        else if (nt.token.kind === 'LBRACKET') bracketDepth += 1;
        else if (nt.token.kind === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
        else if (nt.token.kind === 'LBRACE') braceDepth += 1;
        else if (nt.token.kind === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
        else if (
          parenDepth === 0 &&
          bracketDepth === 0 &&
          braceDepth === 0 &&
          nt.token.kind === 'WORD' &&
          nt.token.lower === lowerWord
        ) {
          return i;
        }
      }
    }
    return -1;
  }

  private parsePossessiveSegmentsSlice(
    tokens: readonly NormalizedToken[],
    fallbackSpan: SourceSpan,
    line: NormalizedLine,
    role: string,
    allowPossessive: boolean
  ): PossessiveSegment[] {
    if (tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        `Expected a ${role} name.`,
        fallbackSpan,
        `Provide a descriptive ${role} name made of words (for example: 'my value').`,
        this.lineTextAt(line, fallbackSpan)
      );
    }

    const rawSegments: NormalizedToken[][] = [[]];
    const possessiveTokens: NormalizedToken[] = [];

    for (const nt of tokens) {
      if (nt.kind === 'RAW' && nt.token.kind === 'POSSESSIVE_S') {
        if (!allowPossessive) {
          throw new LexoraSyntaxError(
            'LEX-SYN-007',
            `Invalid ${role} name containing '${nt.token.lexeme}'.`,
            nt.span,
            `A ${role} name must consist only of words (letters, digits after the first character, or underscores).`,
            this.lineTextAt(line, nt.span)
          );
        }
        if (rawSegments[rawSegments.length - 1]!.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-007',
            possessiveTokens.length === 0
              ? `Unexpected '${nt.token.lexeme}' at the start of ${role} name.`
              : `Expected a property name between possessive ''s' markers.`,
            nt.span,
            `Write '<owner>\'s <property>' (for example: 'person\'s name').`,
            this.lineTextAt(line, nt.span)
          );
        }
        possessiveTokens.push(nt);
        rawSegments.push([]);
        continue;
      }
      rawSegments[rawSegments.length - 1]!.push(nt);
    }

    const lastGroup = rawSegments[rawSegments.length - 1]!;
    if (lastGroup.length === 0 && possessiveTokens.length > 0) {
      const badTok = possessiveTokens[possessiveTokens.length - 1]!;
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        "Expected a property name after ''s'.",
        badTok.span,
        "Provide a property name after ''s' (for example: 'person\'s name').",
        this.lineTextAt(line, badTok.span)
      );
    }

    return rawSegments.map((group, idx) =>
      this.parseIdentifierSlice(
        group,
        group[0]?.span ?? fallbackSpan,
        line,
        idx === 0 ? role : 'property'
      )
    );
  }

  private parseIdentifierSlice(
    tokens: readonly NormalizedToken[],
    fallbackSpan: SourceSpan,
    line: NormalizedLine,
    role: string
  ): { name: string; span: SourceSpan } {
    if (tokens.length === 0) {
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        `Expected a ${role} name.`,
        fallbackSpan,
        `Provide a descriptive ${role} name made of words (for example: 'my value').`,
        this.lineTextAt(line, fallbackSpan)
      );
    }

    const single = tokens[0]!;
    if(tokens.length===1 && single.kind==='RAW' && single.token.kind==='WORD' && !RESERVED_KEYWORDS.has(single.token.lower)) {
      return {name:single.token.lexeme,span:single.span};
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
          this.lineTextAt(line, nt.span)
        );
      }

      if (RESERVED_KEYWORDS.has(nt.token.lower)) {
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          `'${nt.token.lexeme}' is a reserved Lexora keyword and cannot be used in a ${role} name.`,
          nt.span,
          `Choose a non-reserved word instead of '${nt.token.lexeme}'.`,
          this.lineTextAt(line, nt.span)
        );
      }

      words.push(nt.token);
    }

    return {
      name: words.map((w) => w.lexeme).join(' '),
      span: mergeSpans(words[0]!.span, words[words.length - 1]!.span)
    };
  }

  private lineTextAt(line: NormalizedLine, span: SourceSpan): string {
    return line.lineTexts?.get(span.start.line) ?? line.rawText;
  }

  private parseFlexibleValue(tokens: readonly NormalizedToken[], line: NormalizedLine): Expression {
    const first = tokens[0]!;
    const parser = new ExpressionParser(tokens, line.rawText, line.lineTexts);
    // Ordinary sentences can include connectors ("Welcome to Lexora"), numbers
    // and commas. Operators, literals and grouped expressions keep their grammar.
    if (
      first.kind === 'RAW' && first.token.kind === 'WORD' && !parser.startsIndexedItemAccess() &&
      tokens.every((t) => t.kind === 'RAW' &&
        ['WORD', 'INTEGER', 'DECIMAL', 'COMMA'].includes(t.token.kind)) &&
      tokens.some((t) => t.kind === 'RAW' &&
        (t.token.kind !== 'WORD' || RESERVED_KEYWORDS.has(t.token.lower)))
    ) {
      const span = mergeSpans(first.span, tokens[tokens.length - 1]!.span);
      if (span.start.line === span.end.line) {
        const value = this.lineTextAt(line, span).slice(span.start.column - 1, span.end.column - 1);
        return { kind: 'StringLiteral', value, span };
      }
    }
    const value = parser.parseExpression();
    parser.expectEnd();
    // "This is Lexora" can be a sentence. A visible left operand makes it a
    // comparison. Keep symbols, explicit literals and arithmetic unambiguous.
    if (
      value.kind === 'BinaryExpr' && value.left.kind === 'IdentifierExpr' &&
      value.span.start.line === value.span.end.line &&
      tokens.every((t) =>
        (t.kind === 'RAW' && t.token.kind === 'WORD') ||
        (t.kind === 'EXPR_PHRASE' && ['OP_EQ', 'OP_NEQ', 'OP_AND', 'OP_OR'].includes(t.phraseKind))
      )
    ) {
      const { span } = value;
      const text = this.lineTextAt(line, span).slice(span.start.column - 1, span.end.column - 1);
      return { kind: 'UnquotedValueExpr', leadingName: value.left.name, text, expression: value, span };
    }
    return allowBareText(value, first);
  }

  private parseFullExpression(tokens: readonly NormalizedToken[], line: NormalizedLine): Expression {
    const parser = new ExpressionParser(tokens, line.rawText, line.lineTexts);
    const expr = parser.parseExpression();
    parser.expectEnd();
    return expr;
  }

  private parseFullCallArgList(tokens: readonly NormalizedToken[], line: NormalizedLine): CallArgument[] {
    const parser = new ExpressionParser(tokens, line.rawText, line.lineTexts);
    const args = parser.parseCallArgList('full');
    parser.expectEnd();
    return args;
  }

  private tokenText(nt: NormalizedToken): string {
    return normalizedTokenText(nt);
  }
}

class ExpressionParser {
  private pos = 0;
  private inDictEntry = false;

  constructor(
    private readonly tokens: readonly NormalizedToken[],
    private readonly rawText: string,
    private readonly lineTexts?: ReadonlyMap<number, string>
  ) {}

  private withDictEntryState<T>(inEntry: boolean, fn: () => T): T {
    const previous = this.inDictEntry;
    this.inDictEntry = inEntry;
    try {
      return fn();
    } finally {
      this.inDictEntry = previous;
    }
  }

  private lineText(span?: SourceSpan): string {
    if (span) {
      return this.lineTexts?.get(span.start.line) ?? this.rawText;
    }
    return this.rawText;
  }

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
          "Unexpected ':' inside an expression.",
          extra.span,
          "Use ':' between a key and a value, for a named argument, or at the end of a statement.",
          this.lineText(extra.span)
        );
      }
      if (extra.kind === 'RAW' && extra.token.kind === 'SEMICOLON') {
        throw new LexoraSyntaxError(
          'LEX-SYN-011',
          "A semicolon can only appear at the end of a statement.",
          extra.span,
          'Remove the semicolon and place each instruction on its own line.',
          this.lineText(extra.span)
        );
      }
      if (extra.kind === 'RAW' && extra.token.kind === 'LPAREN') {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Unexpected '(' after identifier or expression.",
          extra.span,
          "To call a function in Lexora, write 'run <name> with <args>' or 'the result of running <name> with <args>'.",
          this.lineText(extra.span)
        );
      }
      if (extra.kind === 'RAW' && extra.token.kind === 'EQUALS') {
        throw new LexoraSyntaxError(
          'LEX-SYN-011',
          "Lexora does not use '=' in expressions.",
          extra.span,
          "Use 'is' or 'is equal to' for equality comparisons.",
          this.lineText(extra.span)
        );
      }
      if (this.matchComparisonOpPeek()) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          'Chained comparisons without logical connectors are not supported.',
          extra.span,
          "Combine comparisons explicitly using 'and' or 'or' (for example: 'x > 1 and x < 10').",
          this.lineText(extra.span)
        );
      }
      const label = normalizedTokenText(extra);
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Unexpected '${label}' in expression.`,
        extra.span,
        'Check for missing operators, commas, or extra words.',
        this.lineText(extra.span)
      );
    }
  }

  public parseExpression(): Expression {
    return this.parseOr();
  }

  private parseValue(precedence: 'full' | 'additive'): Expression {
    const first = this.peek()!;
    const value = precedence === 'full' ? this.parseExpression() : this.parseAdditive();
    return allowBareText(value, first);
  }

  // A two-word separator keeps "and" available for boolean expressions.
  private startsAlongWith(offset = 0): boolean {
    const first = this.peek(offset);
    if (first?.kind !== 'RAW' || first.token.kind !== 'WORD' || first.token.lower !== 'along') return false;
    const second = this.peek(offset + 1);
    return second?.kind === 'RAW' && second.token.kind === 'WORD' && second.token.lower === 'with';
  }

  public parseCallArgList(valuePrecedence: 'full' | 'additive'): CallArgument[] {
    const parseValue = () => this.parseValue(valuePrecedence);
    const args: CallArgument[] = [this.parseOneCallArg(parseValue)];

    while (!this.isAtEnd()) {
      const next = this.peek()!;
      if (this.startsAlongWith()) {
        const delimiter = this.advance();
        this.advance();
        if (this.isAtEnd() || this.startsAlongWith()) {
          throw new LexoraSyntaxError('LEX-SYN-010', "Expected an argument after 'along with'.",
            delimiter.span, 'Provide the next argument.', this.lineText(delimiter.span));
        }
        args.push(this.parseOneCallArg(parseValue));
        continue;
      }
      if (next.kind === 'RAW' && next.token.kind === 'COMMA') {
        if (
          valuePrecedence === 'additive' &&
          this.inDictEntry &&
          this.commaStartsOuterDictEntry()
        ) {
          break;
        }
        const comma = this.advance();
        // Skip optional Oxford comma `and`
        const afterComma = this.peek();
        if (
          afterComma &&
          ((afterComma.kind === 'EXPR_PHRASE' && afterComma.phraseKind === 'OP_AND') ||
            (afterComma.kind === 'RAW' &&
              afterComma.token.kind === 'WORD' &&
              afterComma.token.lower === 'and'))
        ) {
          this.advance();
        }
        if (this.isAtEnd()) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            'Expected an expression after comma.',
            comma.span,
            'Remove the trailing comma or add the missing argument.',
            this.lineText(comma.span)
          );
        }
        args.push(this.parseOneCallArg(parseValue));
        continue;
      }
      break;
    }

    return args;
  }

  private parseOneCallArg(parseValue: () => Expression): CallArgument {
    const first = this.peek();
    if (first && first.kind === 'RAW' && first.token.kind === 'COLON') {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        "Expected a parameter name before ':'.",
        first.span,
        "Write 'parameter_name: value' or omit ':' for a positional argument.",
        this.lineText(first.span)
      );
    }

    const second = this.peek(1);
    if (
      first &&
      second &&
      second.kind === 'RAW' &&
      second.token.kind === 'COLON' &&
      !(first.kind === 'RAW' && first.token.kind === 'WORD')
    ) {
      const labelText = normalizedTokenText(first);
      throw new LexoraSyntaxError(
        'LEX-SYN-007',
        `Invalid named argument label '${labelText}'.`,
        first.span,
        'Named arguments must start with a non-reserved parameter name (for example: \'name: "Rahul"\').',
        this.lineText(first.span)
      );
    }

    let wordCount = 0;
    while (true) {
      const tok = this.peek(wordCount);
      if (tok && tok.kind === 'RAW' && tok.token.kind === 'WORD' && !this.startsAlongWith(wordCount)) {
        wordCount += 1;
      } else {
        break;
      }
    }

    const afterWords = this.peek(wordCount);
    if (wordCount > 0 && afterWords && afterWords.kind === 'RAW' && afterWords.token.kind === 'COLON') {
      const words: Token[] = [];
      for (let i = 0; i < wordCount; i++) {
        const nt = this.advance() as Extract<NormalizedToken, { kind: 'RAW' }>;
        if (RESERVED_KEYWORDS.has(nt.token.lower)) {
          throw new LexoraSyntaxError(
            'LEX-SYN-007',
            `'${nt.token.lexeme}' is a reserved Lexora keyword and cannot be used as a named argument label.`,
            nt.span,
            "Choose the parameter's non-reserved name before ':'.",
            this.lineText(nt.span)
          );
        }
        words.push(nt.token);
      }

      const colonTok = this.advance();
      const name = words.map((w) => w.lexeme).join(' ');
      const nameSpan = mergeSpans(words[0]!.span, words[words.length - 1]!.span);

      const valueNext = this.peek();
      if (
        !valueNext ||
        (valueNext.kind === 'RAW' &&
          (valueNext.token.kind === 'COMMA' ||
            valueNext.token.kind === 'RPAREN' ||
            valueNext.token.kind === 'RBRACKET' ||
            valueNext.token.kind === 'RBRACE'))
      ) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected a value expression after ':' for argument '${name}'.`,
          colonTok.span,
          `Provide a value (for example: '${name}: 10').`,
          this.lineText(colonTok.span)
        );
      }

      const value = parseValue();
      return {
        name,
        nameSpan,
        value,
        span: mergeSpans(nameSpan, value.span)
      };
    }

    const value = parseValue();
    return {
      value,
      span: value.span
    };
  }

  public parseArgList(): Expression[] {
    const items: Expression[] = [this.parseValue('full')];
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
            this.lineText(comma.span)
          );
        }
        items.push(this.parseValue('full'));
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
    const right = op === '==' || op === '!=' || op === 'contains' || op === 'has_key'
      ? this.parseValue('additive')
      : this.parseAdditive();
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
        OP_CONTAINS: 'contains',
        OP_HAS_KEY: 'has_key'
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
    const first = this.peek()!;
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
      const rightStart = this.peek()!;
      const right = this.parseMultiplicative();
      left = {
        kind: 'BinaryExpr',
        operator: op,
        left: op === 'concat' ? allowBareText(left, first) : left,
        right: op === 'concat' ? allowBareText(right, rightStart) : right,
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
        this.lineText(last?.span)
      );
    }

    const current = this.peek()!;

    const nextWord = this.peek(1);
    if (current.kind === 'RAW' && current.token.lower === 'function' && nextWord?.kind === 'RAW') {
      if (nextWord.token.lower === 'named') {
        this.advance(); this.advance();
        if (this.isAtEnd()) throw new LexoraSyntaxError('LEX-SYN-007','Provide a function name.',current.span);
        const ref = this.parseWordSegment();
        return {kind:'FunctionRef',name:ref.name,span:mergeSpans(current.span,ref.span)};
      }
      if (nextWord.token.lower === 'taking') {
        this.advance(); this.advance();
        const params: FunctionParameter[] = [];
        while (true) {
          const item=this.peek();
          if (item?.kind!=='RAW' || item.token.kind!=='WORD' || RESERVED_KEYWORDS.has(item.token.lower) || item.token.lower==='returning') {
            throw new LexoraSyntaxError('LEX-SYN-007','Use function taking x returning x plus 1.',item?.span??current.span);
          }
          params.push({name:item.token.lexeme,span:item.span});
          this.advance();
          const delimiter=this.peek();
          if(delimiter?.kind==='RAW' && delimiter.token.lower==='returning') { this.advance(); break; }
          if ((delimiter?.kind==='RAW' && delimiter.token.kind==='COMMA') ||
              (delimiter?.kind==='EXPR_PHRASE' && delimiter.phraseKind==='OP_AND')) { this.advance(); continue; }
          throw new LexoraSyntaxError('LEX-SYN-006','Expected returning after the parameters.',item.span);
        }
        const result=this.parseExpression();
        return {kind:'Lambda',params,result,span:mergeSpans(current.span,result.span)};
      }
    }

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
        case 'EMPTY_DICT':
          this.advance();
          return { kind: 'DictionaryLiteral', entries: [], span: current.span };
        case 'LIST_OF': {
          const header = this.advance();
          if (this.isAtEnd()) {
            throw new LexoraSyntaxError(
              'LEX-SYN-010',
              "Expected items after 'a list of'.",
              header.span,
              "Write 'a list of 1, 2, 3' or 'an empty list'.",
              this.lineText(header.span)
            );
          }
          const elements = this.parseEnglishList();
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
        case 'KEYS_OF': {
          const header = this.advance();
          const target = this.parseTargetExpr(header.span);
          return {
            kind: 'KeysExpr',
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
            this.lineText(current.span)
          );
      }
    }

    if (current.kind === 'INTERPOLATED_STRING') {
      this.advance();
      return this.parseInterpolatedString(current);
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
          this.lineText(open.span)
        );
      }
      const inner = this.withDictEntryState(false, () => this.parseExpression());
      const close = this.peek();
      if (!close || close.kind !== 'RAW' || close.token.kind !== 'RPAREN') {
        const errSpan = close?.span ?? inner.span;
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Expected closing ')' in expression.",
          errSpan,
          "Add ')' after the grouped expression.",
          this.lineText(errSpan)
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
      const elements = this.withDictEntryState(false, () => this.parseArgList());
      const close = this.peek();
      if (!close || close.kind !== 'RAW' || close.token.kind !== 'RBRACKET') {
        const errSpan = close?.span ?? open.span;
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Expected closing ']' for list literal.",
          errSpan,
          "Close the list with ']' (for example: '[1, 2, 3]').",
          this.lineText(errSpan)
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

    if (tok.kind === 'LBRACE') {
      return this.parseDictionaryLiteral();
    }

    if (tok.kind === 'RBRACE') {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Unexpected '}' in expression.`,
        tok.span,
        "Remove the stray '}' or open a dictionary literal with '{ ... }'.",
        this.lineText(tok.span)
      );
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-010',
      `Unexpected '${tok.lexeme}' where a value or expression was expected.`,
      tok.span,
      'Check expression syntax around this token.',
      this.lineText(tok.span)
    );
  }

  private parseDictionaryLiteral(): Expression {
    const open = this.advance();
    const first = this.peek();
    if (first?.kind === 'RAW' && first.token.kind === 'RBRACE') {
      const close = this.advance();
      return {
        kind: 'DictionaryLiteral',
        entries: [],
        span: mergeSpans(open.span, close.span)
      };
    }

    const entries: DictionaryEntry[] = [];
    while (!this.isAtEnd()) {
      const current = this.peek()!;
      if (current.kind === 'RAW' && current.token.kind === 'COMMA') {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Unexpected ',' in dictionary literal.",
          current.span,
          "Write entries as 'key: value' separated by commas.",
          this.lineText(current.span)
        );
      }
      if (current.kind === 'RAW' && current.token.kind === 'RBRACE') {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Unexpected trailing ',' before '}' in dictionary literal.",
          current.span,
          "Remove the trailing comma or add another 'key: value' entry.",
          this.lineText(current.span)
        );
      }

      const { name: key, span: keySpan } = this.parseDictionaryKey();
      const colonTok = this.peek();
      if (!colonTok || colonTok.kind !== 'RAW' || colonTok.token.kind !== 'COLON') {
        const errSpan = colonTok?.span ?? keySpan;
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected ':' after dictionary key '${key}'.`,
          errSpan,
          `Write '${key}: <value>'.`,
          this.lineText(errSpan)
        );
      }
      this.advance();

      const valueNext = this.peek();
      if (
        !valueNext ||
        (valueNext.kind === 'RAW' &&
          (valueNext.token.kind === 'COMMA' || valueNext.token.kind === 'RBRACE'))
      ) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected a value expression after ':' for key '${key}'.`,
          colonTok.span,
          `Provide a value (for example: '${key}: "value"').`,
          this.lineText(colonTok.span)
        );
      }

      const value = this.withDictEntryState(true, () => this.parseExpression());
      entries.push({
        key,
        keySpan,
        value,
        span: mergeSpans(keySpan, value.span)
      });

      const sep = this.peek();
      if (!sep) {
        break;
      }
      if (sep.kind === 'RAW' && sep.token.kind === 'RBRACE') {
        const close = this.advance();
        return {
          kind: 'DictionaryLiteral',
          entries,
          span: mergeSpans(open.span, close.span)
        };
      }
      if (sep.kind === 'RAW' && sep.token.kind === 'COMMA') {
        this.advance();
        continue;
      }

      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        `Expected ',' or '}' after dictionary entry '${key}'.`,
        sep.span,
        "Separate dictionary entries with ',' and close the dictionary with '}'.",
        this.lineText(sep.span)
      );
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-010',
      "Unclosed '{' in dictionary literal.",
      open.span,
      "Add a matching '}' to close the dictionary.",
      this.lineText(open.span)
    );
  }

  private parseDictionaryKey(): PossessiveSegment {
    const next = this.peek();
    if (!next) {
      const lastSpan = this.tokens[this.tokens.length - 1]!.span;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Expected a dictionary key.',
        lastSpan,
        "Write 'key: value' inside '{ ... }'.",
        this.lineText(lastSpan)
      );
    }
    if (next.kind === 'INTERPOLATED_STRING') {
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'String interpolation inside dictionary keys is not supported.',
        next.span,
        'Use a plain quoted string or word key (for example: \'"name": value\' or \'name: value\').',
        this.lineText(next.span)
      );
    }
    if (next.kind === 'RAW' && next.token.kind === 'STRING') {
      this.advance();
      return { name: next.token.stringValue ?? '', span: next.span };
    }
    if (next.kind === 'RAW' && next.token.kind === 'WORD') {
      if (RESERVED_KEYWORDS.has(next.token.lower)) {
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          `Reserved keyword '${next.token.lexeme}' cannot be used as an unquoted dictionary key.`,
          next.span,
          `Wrap the key in quotes (for example: '"${next.token.lexeme}": ...') or choose another key name.`,
          this.lineText(next.span)
        );
      }
      return this.parseWordSegment();
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-010',
      `Invalid dictionary key '${normalizedTokenText(next)}' in dictionary literal.`,
      next.span,
      'Dictionary keys must be non-reserved words or quoted strings (for example: \'name: "Rahul"\').',
      this.lineText(next.span)
    );
  }

  private parseInterpolatedString(
    token: Extract<NormalizedToken, { kind: 'INTERPOLATED_STRING' }>
  ): Expression {
    const parts: InterpolationAstPart[] = token.parts.map((part) => {
      if (part.kind === 'text') {
        return part;
      }
      const subParser = new ExpressionParser(part.tokens, this.rawText, this.lineTexts);
      const expression = subParser.parseExpression();
      subParser.expectEnd();
      return {
        kind: 'expr',
        expression,
        span: part.span
      };
    });
    return {
      kind: 'InterpolatedStringExpr',
      parts,
      span: token.span
    };
  }

  /** "a list of apples and pears" and "a list of apples, pears" share one grammar. */
  private parseEnglishList(): Expression[] {
    const items: Expression[] = [this.parseValue('additive')];
    while (!this.isAtEnd()) {
      const next = this.peek()!;
      if (next.kind === 'RAW' && next.token.kind === 'COMMA') {
        if (this.inDictEntry && this.commaStartsOuterDictEntry()) break;
        this.advance();
        this.matchPhrase('OP_AND');
      } else if (!this.matchPhrase('OP_AND')) {
        break;
      }
      if (this.isAtEnd()) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          'Expected another list item.',
          next.span,
          'Remove the separator or add another item.',
          this.lineText(next.span)
        );
      }
      items.push(this.parseValue('additive'));
    }
    return items;
  }

  private commaStartsOuterDictEntry(): boolean {
    let depth = 0;
    const firstAfterComma = this.tokens[this.pos + 1];
    if (firstAfterComma?.kind === 'RAW' && firstAfterComma.token.kind === 'RBRACE') {
      return true;
    }
    for (let idx = this.pos + 1; idx < this.tokens.length; idx++) {
      const nt = this.tokens[idx]!;
      if (nt.kind !== 'RAW') {
        continue;
      }
      const k = nt.token.kind;
      if (k === 'LPAREN' || k === 'LBRACKET' || k === 'LBRACE') {
        depth += 1;
      } else if (k === 'RPAREN' || k === 'RBRACKET' || k === 'RBRACE') {
        if (depth === 0) {
          return false;
        }
        depth -= 1;
      } else if (depth === 0) {
        if (k === 'COMMA') {
          return false;
        }
        if (k === 'COLON') {
          return true;
        }
      }
    }
    return false;
  }

  public startsIndexedItemAccess(): boolean {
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
          nt.phraseKind === 'OP_HAS_KEY' ||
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

    const indexParser = new ExpressionParser(indexTokens, this.rawText, this.lineTexts);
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
        this.lineText(fallbackSpan)
      );
    }

    const next = this.peek()!;
    if (
      next.kind === 'INTERPOLATED_STRING' ||
      (next.kind === 'RAW' &&
        (next.token.kind === 'LPAREN' ||
          next.token.kind === 'LBRACKET' ||
          next.token.kind === 'LBRACE' ||
          next.token.kind === 'STRING')) ||
      (next.kind === 'EXPR_PHRASE' &&
        (next.phraseKind === 'FIRST_ITEM' ||
          next.phraseKind === 'LAST_ITEM' ||
          next.phraseKind === 'EMPTY_LIST' ||
          next.phraseKind === 'EMPTY_DICT' ||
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
      this.lineText(next.span)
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
        this.lineText(startTok.span)
      );
    }

    let moduleAlias: string | undefined;
    let moduleSpan: SourceSpan | undefined;
    let callee = nameWords.map((w) => w.lexeme).join(' ');
    let memberSpan: SourceSpan | undefined;
    let calleeSpan = mergeSpans(
      nameWords[0]!.span,
      nameWords[nameWords.length - 1]!.span
    );

    const maybePossessive = this.peek();
    if (
      maybePossessive &&
      maybePossessive.kind === 'RAW' &&
      maybePossessive.token.kind === 'POSSESSIVE_S'
    ) {
      const possTok = this.advance();
      const memberWords: Token[] = [];
      while (!this.isAtEnd()) {
        const nt = this.peek()!;
        if (nt.kind !== 'RAW' || nt.token.kind !== 'WORD') {
          break;
        }
        if (nt.token.lower === 'with' || RESERVED_KEYWORDS.has(nt.token.lower)) {
          break;
        }
        this.advance();
        memberWords.push(nt.token);
      }

      if (memberWords.length === 0) {
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          "Expected an exported function name after ''s' in qualified call.",
          possTok.span,
          `Write 'run ${callee}\'s <function name>'.`,
          this.lineText(possTok.span)
        );
      }

      const extraPossessive = this.peek();
      if (
        extraPossessive &&
        extraPossessive.kind === 'RAW' &&
        extraPossessive.token.kind === 'POSSESSIVE_S'
      ) {
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          "Qualified module calls only support '<module>'s <function>'.",
          extraPossessive.span,
          `Write 'run ${callee}\'s ${memberWords.map((w) => w.lexeme).join(' ')}'.`,
          this.lineText(extraPossessive.span)
        );
      }

      moduleAlias = callee;
      moduleSpan = calleeSpan;
      callee = memberWords.map((w) => w.lexeme).join(' ');
      memberSpan = mergeSpans(memberWords[0]!.span, memberWords[memberWords.length - 1]!.span);
      calleeSpan = mergeSpans(moduleSpan, memberSpan);
    }

    let args: CallArgument[] = [];
    const maybeWith = this.peek();
    if (
      maybeWith &&
      maybeWith.kind === 'RAW' &&
      maybeWith.token.kind === 'WORD' &&
      maybeWith.token.lower === 'with'
    ) {
      const withTok = this.advance();
      const callLabel = moduleAlias ? `${moduleAlias}'s ${callee}` : callee;
      if (this.isAtEnd()) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          `Expected arguments after 'with' when calling '${callLabel}'.`,
          withTok.span,
          `Provide arguments (for example: 'run ${callLabel} with 1, 2').`,
          this.lineText(withTok.span)
        );
      }
      args = this.parseCallArgList('additive');
    }

    const endSpan = args.length > 0 ? args[args.length - 1]!.span : calleeSpan;
    return {
      kind: 'CallExpr',
      ...(moduleAlias !== undefined ? { moduleAlias, moduleSpan, memberSpan } : {}),
      callee,
      calleeSpan,
      args,
      span: mergeSpans(startTok.span, endSpan)
    };
  }

  private parseIdentifierExpr(): Expression {
    const first = this.parseWordSegment();
    const segments: PossessiveSegment[] = [first];

    while (!this.isAtEnd()) {
      const next = this.peek();
      if (!next || next.kind !== 'RAW' || next.token.kind !== 'POSSESSIVE_S') {
        break;
      }
      const possTok = this.advance();
      segments.push(this.parseWordSegment(possTok.span));
    }

    if (segments.length === 1) {
      return {
        kind: 'IdentifierExpr',
        name: first.name,
        span: first.span
      };
    }

    return {
      kind: 'PropertyAccessExpr',
      segments,
      span: mergeSpans(segments[0]!.span, segments[segments.length - 1]!.span)
    };
  }

  private parseWordSegment(afterPossessiveSpan?: SourceSpan): PossessiveSegment {
    const words: Token[] = [];
    while (!this.isAtEnd()) {
      const nt = this.peek()!;
      if (nt.kind !== 'RAW' || nt.token.kind !== 'WORD') {
        break;
      }
      if (nt.token.lower === 'along' && words.length && this.startsAlongWith()) break;
      if (RESERVED_KEYWORDS.has(nt.token.lower)) {
        if (words.length === 0) {
          if (afterPossessiveSpan) {
            throw new LexoraSyntaxError(
              'LEX-SYN-007',
              `Expected a property name after ''s', found reserved keyword '${nt.token.lexeme}'.`,
              nt.span,
              "Provide a non-reserved property name after ''s' (for example: 'person\'s name').",
              this.lineText(nt.span)
            );
          }
          throw new LexoraSyntaxError(
            'LEX-SYN-007',
            `Unexpected reserved keyword '${nt.token.lexeme}' in expression.`,
            nt.span,
            'Use a variable name or valid expression here.',
            this.lineText(nt.span)
          );
        }
        break;
      }
      this.advance();
      words.push(nt.token);
    }

    if (words.length === 0) {
      if (afterPossessiveSpan) {
        throw new LexoraSyntaxError(
          'LEX-SYN-007',
          "Expected a property name after ''s'.",
          afterPossessiveSpan,
          "Provide a property name after ''s' (for example: 'person\'s name').",
          this.lineText(afterPossessiveSpan)
        );
      }
      const cur = this.peek()!;
      throw new LexoraSyntaxError(
        'LEX-SYN-010',
        'Expected an identifier.',
        cur.span,
        undefined,
        this.lineText(cur.span)
      );
    }

    return {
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
