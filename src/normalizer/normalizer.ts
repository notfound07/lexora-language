import { LexoraSyntaxError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { mergeSpans } from '../core/types.js';
import type { LexedLine, Token, TokenKind } from '../lexer/tokens.js';
import {
  DEFAULT_PHRASE_REGISTRY,
  PhraseRegistry,
  type ExpressionPhraseKind,
  type ExpressionPhrasePattern,
  type StatementIntent,
  type StatementPhrasePattern
} from './phrase-registry.js';

interface OpenDelimiter {
  readonly kind: 'LPAREN' | 'LBRACKET' | 'LBRACE';
  readonly token: Token;
  readonly rawText: string;
}

interface FoldedLogicalLine {
  readonly line: LexedLine;
  readonly lineTexts: ReadonlyMap<number, string>;
}

const STATEMENT_ENDINGS: ReadonlySet<TokenKind> = new Set([
  'DOT', 'SEMICOLON', 'COMMA', 'SLASH', 'COLON', 'TERMINATOR'
]);

const TRAILING_CONTINUATION_TOKENS: ReadonlySet<TokenKind> = new Set([
  'PLUS',
  'MINUS',
  'STAR',
  'SLASH',
  'PERCENT',
  'EQ_EQ',
  'BANG_EQ',
  'GTE',
  'LTE',
  'GT',
  'LT',
  'COMMA'
]);

const TRAILING_CONTINUATION_WORDS: ReadonlySet<string> = new Set([
  'with',
  'of',
  'in'
]);

const CONTINUATION_EXPRESSION_PHRASES: ReadonlySet<ExpressionPhraseKind> = new Set([
  'OP_GTE',
  'OP_LTE',
  'OP_NEQ',
  'OP_GT',
  'OP_LT',
  'OP_EQ',
  'OP_CONTAINS',
  'OP_HAS_KEY',
  'OP_PLUS',
  'OP_MINUS',
  'OP_MUL',
  'OP_DIV',
  'OP_MOD',
  'OP_CONCAT',
  'OP_AND',
  'OP_OR',
  'OP_NOT',
  'LIST_OF',
  'FIRST_ITEM',
  'LAST_ITEM',
  'LENGTH_OF',
  'KEYS_OF',
  'CALL_EXPR'
]);

const CLAUSE_DELIMITER_WORDS: Readonly<Partial<Record<StatementIntent, string>>> = {
  CONSTANT: 'as',
  DECLARE_VAR: 'as',
  DECLARE_VAR_LET: 'be',
  ASSIGN_VAR: 'to',
  ADD_TO: 'to',
  APPEND_TO: 'to',
  SUBTRACT_FROM: 'from',
  INCREASE_BY: 'by',
  DECREASE_BY: 'by',
  MULTIPLY_BY: 'by',
  DIVIDE_BY: 'by'
};

export type NormalizedInterpolationPart =
  | {
      readonly kind: 'text';
      readonly value: string;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'expr';
      readonly tokens: readonly NormalizedToken[];
      readonly span: SourceSpan;
    };

export type NormalizedToken =
  | {
      readonly kind: 'RAW';
      readonly token: Token;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'INTERPOLATED_STRING';
      readonly rawLexeme: string;
      readonly parts: readonly NormalizedInterpolationPart[];
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'EXPR_PHRASE';
      readonly phraseKind: ExpressionPhraseKind;
      readonly canonical: string;
      readonly span: SourceSpan;
    };

export interface NormalizedLine {
  readonly lineNumber: number;
  readonly indent: number;
  readonly rawText: string;
  readonly lineTexts?: ReadonlyMap<number, string> | undefined;
  readonly intent: StatementIntent;
  readonly headerSpan: SourceSpan;
  readonly tokens: readonly NormalizedToken[];
}

/**
 * Normalizes recognized controlled-English instruction and expression phrases
 * while preserving all string literals and user identifiers untouched.
 */
function group<T extends {words:readonly string[]}>(patterns:readonly T[],last=false) {
  const map=new Map<string,T[]>();
  for(const p of patterns) {
    const word=p.words[last?p.words.length-1:0]!;
    const group=map.get(word);
    if(group) group.push(p); else map.set(word,[p]);
  }
  return map;
}
function indexPhrases(registry:PhraseRegistry) {
  return {
    statements:group(registry.statementPhrases),
    hints:group(registry.unsupportedHints),
    phrases:group(registry.expressionPhrases),
    endings:group(registry.expressionPhrases.filter(p=>CONTINUATION_EXPRESSION_PHRASES.has(p.kind)),true)
  };
}
const defaultIndex=indexPhrases(DEFAULT_PHRASE_REGISTRY);
const noPatterns:readonly ExpressionPhrasePattern[]=[];
export class SentenceNormalizer {
  private readonly index:ReturnType<typeof indexPhrases>;

  constructor(registry: PhraseRegistry = DEFAULT_PHRASE_REGISTRY) {
    this.index = registry===DEFAULT_PHRASE_REGISTRY?defaultIndex:indexPhrases(registry);
  }

  public normalize(lines: readonly LexedLine[]): NormalizedLine[] {
    return this.foldLogicalLines(lines).map((folded) =>
      this.normalizeLine(folded.line, folded.lineTexts)
    );
  }

  public normalizeLine(
    line: LexedLine,
    lineTexts?: ReadonlyMap<number, string>
  ): NormalizedLine {
    const rawTokens = [...line.tokens];

    // Strip punctuation only after folding. Commas and slashes inside expressions survive.
    while (rawTokens.length && STATEMENT_ENDINGS.has(rawTokens[rawTokens.length - 1]!.kind)) {
      // Preserve a missing argument in "Run greet with name:" for the parser.
      if (rawTokens.at(-1)!.kind === 'COLON' && this.hasContinuationEnding(rawTokens)) break;
      rawTokens.pop();
    }

    if (rawTokens.length === 0) {
      const onlyToken = line.tokens[0]!;
      throw new LexoraSyntaxError(
        'LEX-SYN-005',
        'Empty statement with only punctuation.',
        onlyToken.span,
        'Remove the stray punctuation or write a valid Lexora instruction.',
        line.rawText
      );
    }

    let matchedStatement = this.matchStatementPhrase(rawTokens);
    if (matchedStatement && ['MATCH','WHEN'].includes(matchedStatement.intent) &&
        this.shortBindingSeparator(rawTokens) === 1) matchedStatement = undefined;
    const matchedHint = this.matchUnsupportedHint(rawTokens);
    if (
      matchedHint &&
      (!matchedStatement ||
        (matchedHint.words.length > matchedStatement.words.length &&
          this.findTopLevelWord(rawTokens.slice(matchedStatement.words.length), 'as') === -1))
    ) {
      const span = mergeSpans(rawTokens[0]!.span, rawTokens[matchedHint.words.length - 1]!.span);
      throw new LexoraSyntaxError(
        'LEX-SYN-005',
        matchedHint.message,
        span,
        matchedHint.suggestion,
        line.rawText
      );
    }

    if (!matchedStatement) {
      const separator = this.shortBindingSeparator(rawTokens);
      if (separator === -1) {
        throw this.buildUnknownPhraseError(rawTokens, line.rawText);
      }
      return {
        lineNumber: line.lineNumber,
        indent: line.indent,
        rawText: line.rawText,
        lineTexts,
        intent: 'SHORT_BINDING',
        headerSpan: mergeSpans(rawTokens[0]!.span, rawTokens[separator]!.span),
        tokens: this.normalizeAfterDelimiter(rawTokens, separator)
      };
    }

    const headerTokens = rawTokens.slice(0, matchedStatement.words.length);
    const headerSpan = mergeSpans(headerTokens[0]!.span, headerTokens[headerTokens.length - 1]!.span);
    const bodyTokens = rawTokens.slice(matchedStatement.words.length);

    const normalizedBody = this.normalizeBodyTokens(
      matchedStatement.intent,
      bodyTokens
    );

    return {
      lineNumber: line.lineNumber,
      indent: line.indent,
      rawText: line.rawText,
      lineTexts,
      intent: matchedStatement.intent,
      headerSpan,
      tokens: normalizedBody
    };
  }

  // A leading instruction always wins. In particular, "Say x is y" is a comparison.
  private shortBindingSeparator(tokens: readonly Token[]): number {
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.kind === 'EQUALS' || (token.kind === 'WORD' && token.lower === 'is')) {
        return i > 0 ? i : -1;
      }
      if (token.kind !== 'WORD') return -1;
    }
    return -1;
  }

  private matchStatementPhrase(tokens: readonly Token[]): StatementPhrasePattern | undefined {
    for (const pattern of this.index.statements.get(tokens[0]?.lower??"")??[]) {
      if (tokens.length < pattern.words.length) {
        continue;
      }
      let matches = true;
      for (let i = 0; i < pattern.words.length; i++) {
        const tok = tokens[i]!;
        if (tok.kind !== 'WORD' || tok.lower !== pattern.words[i]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return pattern;
      }
    }
    return undefined;
  }

  private matchUnsupportedHint(tokens: readonly Token[]) {
    for (const hint of this.index.hints.get(tokens[0]?.lower??"")??[]) {
      if (tokens.length < hint.words.length) {
        continue;
      }
      let matches = true;
      for (let i = 0; i < hint.words.length; i++) {
        const tok = tokens[i]!;
        if (tok.kind !== 'WORD' || tok.lower !== hint.words[i]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return hint;
      }
    }
    return undefined;
  }

  private buildUnknownPhraseError(tokens: readonly Token[], rawText: string): LexoraSyntaxError {
    const matchedHint = this.matchUnsupportedHint(tokens);
    if (matchedHint) {
      const span = mergeSpans(tokens[0]!.span, tokens[matchedHint.words.length - 1]!.span);
      return new LexoraSyntaxError(
        'LEX-SYN-005',
        matchedHint.message,
        span,
        matchedHint.suggestion,
        rawText
      );
    }

    // '=' after an invalid target is not a comparison.
    const eqTok = tokens.find((t) => t.kind === 'EQUALS');
    if (eqTok) {
      return new LexoraSyntaxError(
        'LEX-SYN-011',
        "Expected a variable name before '='.",
        eqTok.span,
        "Try 'age = 25' or 'Remember age as 25'. Use 'is' or '==' for comparisons.",
        rawText
      );
    }

    const first = tokens[0]!;
    return new LexoraSyntaxError(
      'LEX-SYN-005',
      `Unrecognized instruction starting with '${first.lexeme}'.`,
      first.span,
      "Try 'name is Aman', 'age = 25', or an instruction such as 'Say', 'Remember', 'Set', 'If', or 'Repeat'.",
      rawText
    );
  }

  /**
   * Preserves identifier segments verbatim while normalizing expression segments.
   */
  private normalizeBodyTokens(
    intent: StatementPhrasePattern['intent'],
    tokens: readonly Token[]
  ): NormalizedToken[] {
    switch (intent) {
      case 'CONSTANT':
      case 'DECLARE_VAR':
        return this.normalizeIdentBeforeDelimiter(tokens, 'as');

      case 'DECLARE_VAR_LET':
        return this.normalizeIdentBeforeDelimiter(tokens, 'be');

      case 'ASSIGN_VAR':
        return this.normalizeIdentBeforeDelimiter(tokens, 'to');

      case 'ADD_TO':
      case 'APPEND_TO':
        return this.normalizeExprBeforeIdentDelimiter(tokens, 'to');

      case 'SUBTRACT_FROM':
        return this.normalizeExprBeforeIdentDelimiter(tokens, 'from');

      case 'INCREASE_BY':
      case 'DECREASE_BY':
      case 'MULTIPLY_BY':
      case 'DIVIDE_BY':
        return this.normalizeIdentBeforeDelimiter(tokens, 'by');

      case 'FOR_RANGE':
        return this.normalizeIdentBeforeDelimiter(tokens, 'from');
      case 'FOR_EACH_START':
        return this.normalizeIdentBeforeDelimiter(tokens, this.findTopLevelWord(tokens,'in') >= 0 ? 'in' : 'from');
      case 'END_MATCH':
      case 'MATCH':
      case 'WHEN':
        return this.normalizeExpressionTokens(tokens);

      case 'FUNC_DECL':
        return this.normalizeFuncDeclTokens(tokens);

      case 'END_IF':
      case 'END_REPEAT':
      case 'END_FOR':
      case 'END_WHILE':
      case 'END_UNTIL':
      case 'END_FUNC':
      case 'END_BLOCK':
      case 'BREAK':
      case 'CONTINUE':
      case 'ELSE':
      case 'IMPORT':
        // Empty block closers, control keywords, and import clauses keep raw tokens
        return tokens.map((token) => ({ kind: 'RAW', token, span: token.span }));

      case 'CALL_STMT':
        return this.normalizeIdentBeforeDelimiter(tokens, 'with');

      case 'IF_START':
      case 'ELSE_IF': {
        // Optional trailing 'then' on conditionals
        const trimmed = [...tokens];
        const last = trimmed[trimmed.length - 1];
        if (last && last.kind === 'WORD' && last.lower === 'then') {
          trimmed.pop();
        }
        return this.normalizeExpressionTokens(trimmed);
      }

      case 'REPEAT_START': {
        // Keep trailing 'times'/'time' raw; normalize the count expression before it
        const last = tokens[tokens.length - 1];
        if (last && last.kind === 'WORD' && (last.lower === 'times' || last.lower === 'time')) {
          return [
            ...this.normalizeExpressionTokens(tokens.slice(0, -1)),
            { kind: 'RAW', token: last, span: last.span }
          ];
        }
        return this.normalizeExpressionTokens(tokens);
      }

      case 'WHILE_START':
      case 'UNTIL_START':
      case 'OUTPUT':
      case 'RETURN':
        return this.normalizeExpressionTokens(tokens);
    }
  }

  private normalizeFuncDeclTokens(tokens: readonly Token[]): NormalizedToken[] {
    const paramStart = this.findFuncParamStartIndex(tokens);
    if (paramStart === -1) {
      return tokens.map((token) => ({ kind: 'RAW', token, span: token.span }));
    }

    const prefix = tokens
      .slice(0, paramStart)
      .map((token) => ({ kind: 'RAW' as const, token, span: token.span }));
    const paramTokens = this.normalizeFuncParamTokens(tokens.slice(paramStart));
    return [...prefix, ...paramTokens];
  }

  private findFuncParamStartIndex(tokens: readonly Token[]): number {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok.kind === 'LPAREN') parenDepth += 1;
      else if (tok.kind === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
      else if (tok.kind === 'LBRACKET') bracketDepth += 1;
      else if (tok.kind === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (tok.kind === 'LBRACE') braceDepth += 1;
      else if (tok.kind === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
      else if (
        parenDepth === 0 &&
        bracketDepth === 0 &&
        braceDepth === 0 &&
        tok.kind === 'WORD'
      ) {
        if (
          tok.lower === 'that' &&
          tokens[i + 1]?.kind === 'WORD' &&
          tokens[i + 1]!.lower === 'accepts'
        ) {
          return i + 2;
        }
        if (tok.lower === 'with') {
          return i + 1;
        }
      }
    }

    return -1;
  }

  private normalizeFuncParamTokens(tokens: readonly Token[]): NormalizedToken[] {
    if (tokens.length === 1 && tokens[0]!.kind === 'WORD' && tokens[0]!.lower === 'nothing') {
      return [{ kind: 'RAW', token: tokens[0]!, span: tokens[0]!.span }];
    }

    const out: NormalizedToken[] = [];
    let i = 0;
    let sawEqualsInSegment = false;

    while (i < tokens.length) {
      const tok = tokens[i]!;
      if (tok.kind === 'COMMA') {
        out.push({ kind: 'RAW', token: tok, span: tok.span });
        i += 1;
        if (i < tokens.length && tokens[i]!.kind === 'WORD' && tokens[i]!.lower === 'and') {
          const andTok = tokens[i]!;
          out.push({ kind: 'RAW', token: andTok, span: andTok.span });
          i += 1;
        }
        sawEqualsInSegment = false;
        continue;
      }

      if (tok.kind === 'WORD' && tok.lower === 'and' && !sawEqualsInSegment) {
        out.push({ kind: 'RAW', token: tok, span: tok.span });
        i += 1;
        sawEqualsInSegment = false;
        continue;
      }

      if (tok.kind === 'EQUALS' && !sawEqualsInSegment) {
        sawEqualsInSegment = true;
        out.push({ kind: 'RAW', token: tok, span: tok.span });
        i += 1;
        const exprEnd = this.findFuncDefaultExprEnd(tokens, i);
        out.push(...this.normalizeExpressionTokens(tokens.slice(i, exprEnd)));
        i = exprEnd;
        continue;
      }

      out.push({ kind: 'RAW', token: tok, span: tok.span });
      i += 1;
    }

    return out;
  }

  private findFuncDefaultExprEnd(tokens: readonly Token[], startIndex: number): number {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = startIndex; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok.kind === 'LPAREN') parenDepth += 1;
      else if (tok.kind === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
      else if (tok.kind === 'LBRACKET') bracketDepth += 1;
      else if (tok.kind === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (tok.kind === 'LBRACE') braceDepth += 1;
      else if (tok.kind === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
      else if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
        if (tok.kind === 'COMMA') {
          return i;
        }
        // Only split on `and` after `=` if the upcoming segment introduces another `=` parameter default.
        if (
          tok.kind === 'WORD' &&
          tok.lower === 'and' &&
          this.nextParamSegmentHasEquals(tokens, i + 1)
        ) {
          return i;
        }
      }
    }

    return tokens.length;
  }

  private nextParamSegmentHasEquals(tokens: readonly Token[], startIndex: number): boolean {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = startIndex; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok.kind === 'LPAREN') parenDepth += 1;
      else if (tok.kind === 'RPAREN') parenDepth = Math.max(0, parenDepth - 1);
      else if (tok.kind === 'LBRACKET') bracketDepth += 1;
      else if (tok.kind === 'RBRACKET') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (tok.kind === 'LBRACE') braceDepth += 1;
      else if (tok.kind === 'RBRACE') braceDepth = Math.max(0, braceDepth - 1);
      else if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
        if (tok.kind === 'EQUALS') {
          return true;
        }
        if (tok.kind === 'COMMA' || (tok.kind === 'WORD' && tok.lower === 'and')) {
          return false;
        }
      }
    }

    return false;
  }

  private normalizeIdentBeforeDelimiter(
    tokens: readonly Token[],
    delimiterWord: string
  ): NormalizedToken[] {
    return this.normalizeAfterDelimiter(tokens, this.findTopLevelWord(tokens, delimiterWord));
  }

  private normalizeAfterDelimiter(tokens: readonly Token[], idx: number): NormalizedToken[] {
    if (idx === -1) {
      return tokens.map((token) => ({ kind: 'RAW', token, span: token.span }));
    }

    const identTokens = tokens.slice(0, idx).map((token) => ({
      kind: 'RAW' as const,
      token,
      span: token.span
    }));
    const delimToken = tokens[idx]!;
    const exprTokens = this.normalizeExpressionTokens(tokens.slice(idx + 1));

    return [
      ...identTokens,
      { kind: 'RAW', token: delimToken, span: delimToken.span },
      ...exprTokens
    ];
  }

  private normalizeExprBeforeIdentDelimiter(
    tokens: readonly Token[],
    delimiterWord: string
  ): NormalizedToken[] {
    const idx = this.findTopLevelWord(tokens, delimiterWord);
    if (idx === -1) {
      return this.normalizeExpressionTokens(tokens);
    }

    const exprTokens = this.normalizeExpressionTokens(tokens.slice(0, idx));
    const delimToken = tokens[idx]!;
    const identTokens = tokens.slice(idx + 1).map((token) => ({
      kind: 'RAW' as const,
      token,
      span: token.span
    }));

    return [
      ...exprTokens,
      { kind: 'RAW', token: delimToken, span: delimToken.span },
      ...identTokens
    ];
  }

  private findTopLevelWord(tokens: readonly Token[], wordLower: string): number {
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok.kind === 'LPAREN') {
        parenDepth += 1;
      } else if (tok.kind === 'RPAREN') {
        parenDepth = Math.max(0, parenDepth - 1);
      } else if (tok.kind === 'LBRACKET') {
        bracketDepth += 1;
      } else if (tok.kind === 'RBRACKET') {
        bracketDepth = Math.max(0, bracketDepth - 1);
      } else if (tok.kind === 'LBRACE') {
        braceDepth += 1;
      } else if (tok.kind === 'RBRACE') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (
        parenDepth === 0 &&
        bracketDepth === 0 &&
        braceDepth === 0 &&
        tok.kind === 'WORD' &&
        tok.lower === wordLower
      ) {
        return i;
      }
    }

    return -1;
  }

  /**
   * Normalizes recognized expression phrases while leaving string tokens, numbers,
   * and user identifiers untouched.
   */
  public normalizeExpressionTokens(tokens: readonly Token[]): NormalizedToken[] {
    const out: NormalizedToken[] = [];
    let i = 0;

    while (i < tokens.length) {
      const tok = tokens[i]!;

      // Normalize interpolation expression slices inside interpolated strings recursively
      if (tok.kind === 'STRING' && tok.interpolationParts) {
        out.push({
          kind: 'INTERPOLATED_STRING',
          rawLexeme: tok.lexeme,
          parts: tok.interpolationParts.map((part) =>
            part.kind === 'text'
              ? part
              : {
                  kind: 'expr',
                  tokens: this.normalizeExpressionTokens(part.tokens),
                  span: part.span
                }
          ),
          span: tok.span
        });
        i += 1;
        continue;
      }

      // Never normalize non-word tokens (STRING, INTEGER, DECIMAL, punctuation, symbols)
      if (tok.kind !== 'WORD') {
        out.push({ kind: 'RAW', token: tok, span: tok.span });
        i += 1;
        continue;
      }

      // Check longest-match expression phrase
      const matched = this.matchExpressionPhraseAt(tokens, i);
      if (matched) {
        const endTok = tokens[i + matched.words.length - 1]!;
        const span = mergeSpans(tok.span, endTok.span);
        out.push({
          kind: 'EXPR_PHRASE',
          phraseKind: matched.kind,
          canonical: matched.canonical,
          span
        });
        i += matched.words.length;

        // If this phrase starts a function call expression (`run` / `the result of running`),
        // preserve the immediately following function name tokens up to `with`/operator/delimiter raw!
        if (matched.kind === 'CALL_EXPR') {
          while (i < tokens.length) {
            const nameTok = tokens[i]!;
            if (nameTok.kind === 'POSSESSIVE_S') {
              out.push({ kind: 'RAW', token: nameTok, span: nameTok.span });
              i += 1;
              continue;
            }
            if (nameTok.kind !== 'WORD') {
              break;
            }
            if (nameTok.lower === 'with') {
              out.push({ kind: 'RAW', token: nameTok, span: nameTok.span });
              i += 1;
              break;
            }
            if (this.isCallNameStopWord(tokens, i)) {
              break;
            }
            out.push({ kind: 'RAW', token: nameTok, span: nameTok.span });
            i += 1;
          }
        }
        continue;
      }

      // Leave unrecognized WORDs (identifiers, contextual nouns like `item`, `of`, `with`) untouched
      out.push({ kind: 'RAW', token: tok, span: tok.span });
      i += 1;
    }

    return out;
  }

  private matchExpressionPhraseAt(tokens: readonly Token[], startIndex: number) {
    for (const pattern of this.index.phrases.get(tokens[startIndex]!.lower)??noPatterns) {
      if (this.matchesWordSequenceAt(tokens, startIndex, pattern.words)) {
        return pattern;
      }
    }
    return undefined;
  }

  private matchesWordSequenceAt(
    tokens: readonly Token[],
    startIndex: number,
    words: readonly string[]
  ): boolean {
    if (startIndex < 0 || startIndex + words.length > tokens.length) {
      return false;
    }
    for (let offset = 0; offset < words.length; offset++) {
      const tok = tokens[startIndex + offset]!;
      if (tok.kind !== 'WORD' || tok.lower !== words[offset]) {
        return false;
      }
    }
    return true;
  }

  private isCallNameStopWord(tokens: readonly Token[], index: number): boolean {
    const tok = tokens[index]!;
    if (tok.kind !== 'WORD') {
      return true;
    }
    // Stop function name if an expression phrase (operator, cast, etc.) starts here
    if (this.matchExpressionPhraseAt(tokens, index) !== undefined) {
      return true;
    }
    return tok.lower === 'times' || tok.lower === 'time' || tok.lower === 'then' || tok.lower === 'of' || tok.lower === 'in';
  }

  /**
   * Folds physical lines that continue an expression across line breaks (open `(...)`/`[...]`
   * or explicit trailing continuation operators/keywords) into logical lines while keeping each
   * token's physical span and per-line source text intact.
   */
  private foldLogicalLines(lines: readonly LexedLine[]): FoldedLogicalLine[] {
    const folded: FoldedLogicalLine[] = [];
    let i = 0;

    while (i < lines.length) {
      const startLine = lines[i]!;
      const combinedTokens: Token[] = [];
      const lineTexts = new Map<number, string>();
      const delimiterStack: OpenDelimiter[] = [];
      let mismatchedDelimiter = false;
      let j = i;

      while (j < lines.length) {
        const current = lines[j]!;
        lineTexts.set(current.lineNumber, current.rawText);

        for (const tok of current.tokens) {
          combinedTokens.push(tok);
          if (tok.kind === 'LPAREN' || tok.kind === 'LBRACKET' || tok.kind === 'LBRACE') {
            delimiterStack.push({ kind: tok.kind, token: tok, rawText: current.rawText });
          } else if (tok.kind === 'RPAREN' || tok.kind === 'RBRACKET' || tok.kind === 'RBRACE') {
            const expectedOpen =
              tok.kind === 'RPAREN'
                ? 'LPAREN'
                : tok.kind === 'RBRACKET'
                  ? 'LBRACKET'
                  : 'LBRACE';
            const top = delimiterStack[delimiterStack.length - 1];
            if (top && top.kind === expectedOpen) {
              delimiterStack.pop();
            } else if (top) {
              // Stop folding on mismatched closer so ExpressionParser reports the mismatch there.
              mismatchedDelimiter = true;
            }
          }
        }
        j += 1;

        if (mismatchedDelimiter) {
          break;
        }

        const nextLine = lines[j];
        if (!nextLine) {
          if (delimiterStack.length > 0) {
            throw this.createUnclosedDelimiterError(delimiterStack[delimiterStack.length - 1]!);
          }
          break;
        }

        if (delimiterStack.length > 0) {
          continue;
        }

        if (!this.shouldContinueLogicalLine(startLine, combinedTokens, nextLine)) {
          break;
        }
      }

      folded.push({
        line: {
          lineNumber: startLine.lineNumber,
          indent: startLine.indent,
          rawText: startLine.rawText,
          tokens: combinedTokens
        },
        lineTexts
      });
      i = j;
    }

    return folded;
  }

  private createUnclosedDelimiterError(unclosed: OpenDelimiter): LexoraSyntaxError {
    if (unclosed.kind === 'LBRACE') {
      return new LexoraSyntaxError(
        'LEX-SYN-010',
        "Unclosed '{' in dictionary literal.",
        unclosed.token.span,
        "Add a matching '}' to close the dictionary.",
        unclosed.rawText
      );
    }
    if (unclosed.kind === 'LBRACKET') {
      return new LexoraSyntaxError(
        'LEX-SYN-010',
        "Unclosed '[' in list literal.",
        unclosed.token.span,
        "Add a matching ']' to close the list.",
        unclosed.rawText
      );
    }
    return new LexoraSyntaxError(
      'LEX-SYN-010',
      "Unclosed '(' in expression.",
      unclosed.token.span,
      "Add a matching ')' to close the group.",
      unclosed.rawText
    );
  }

  private shouldContinueLogicalLine(
    startLine: LexedLine,
    combinedTokens: readonly Token[],
    nextLine: LexedLine
  ): boolean {
    if (!this.hasContinuationEnding(combinedTokens)) {
      return false;
    }
    const nextStatement = this.matchStatementPhrase(nextLine.tokens);
    if (nextStatement && !this.canAcceptNextLine(startLine, nextLine, nextStatement)) return false;

    const last = combinedTokens[combinedTokens.length - 1]!;
    const nextSeparator = nextStatement ? -1 : this.shortBindingSeparator(nextLine.tokens);
    const header = this.matchStatementPhrase(combinedTokens);
    if (last.kind === 'COMMA' || last.kind === 'SLASH') {
      if (nextStatement) return !header?.isBlockHeader;
      if (nextSeparator === -1) return true;
      // A parameter default can look like a new binding after a comma.
      if (header?.intent === 'FUNC_DECL' && last.kind === 'COMMA') return true;
      // Keep spaced, continued division such as "10 /" then "n is 2".
      const previous = combinedTokens.at(-2);
      return last.kind === 'SLASH' && nextLine.tokens[nextSeparator]!.kind === 'WORD' &&
        previous !== undefined && previous.span.end.offset < last.span.start.offset;
    }
    // A new statement must not become the missing value of "name =" or "name is".
    return nextSeparator === -1 || nextLine.indent > startLine.indent || !!header ||
      this.shortBindingSeparator(combinedTokens) !== combinedTokens.length - 1;
  }

  private hasContinuationEnding(tokens: readonly Token[]): boolean {
    if (tokens.length === 0) {
      return false;
    }

    const last = tokens[tokens.length - 1]!;
    if (TRAILING_CONTINUATION_TOKENS.has(last.kind)) {
      return true;
    }

    const matchedStatement = this.matchStatementPhrase(tokens);
    const exprSearchTokens = matchedStatement
      ? tokens.slice(matchedStatement.words.length)
      : tokens;

    if (last.kind === 'EQUALS' && matchedStatement?.intent === 'FUNC_DECL') {
      return this.findFuncParamStartIndex(exprSearchTokens) !== -1;
    }

    const binding = matchedStatement ? -1 : this.shortBindingSeparator(tokens);
    if (last.kind === 'EQUALS' && binding === tokens.length - 1) return true;

    if (
      last.kind === 'COLON' &&
      (binding !== -1 || (matchedStatement && !matchedStatement.isBlockHeader)) &&
      this.findTopLevelWord(exprSearchTokens, 'with') !== -1
    ) {
      return true;
    }

    if (last.kind !== 'WORD') {
      return false;
    }
    if (TRAILING_CONTINUATION_WORDS.has(last.lower)) {
      return true;
    }

    // `Repeat <count> times` ends with `times`/`time` as a loop delimiter, never `OP_MUL`.
    if (
      matchedStatement?.intent === 'REPEAT_START' &&
      (last.lower === 'times' || last.lower === 'time')
    ) {
      return false;
    }

    if (this.endsWithContinuationExpressionPhrase(exprSearchTokens)) {
      return true;
    }

    if (!matchedStatement) {
      return false;
    }

    const delimWord = CLAUSE_DELIMITER_WORDS[matchedStatement.intent];
    if (delimWord && exprSearchTokens.length >= 2 && last.lower === delimWord) {
      return true;
    }

    if (matchedStatement.intent === 'FUNC_DECL' && exprSearchTokens.length >= 3) {
      const prev = exprSearchTokens[exprSearchTokens.length - 2]!;
      return prev.kind === 'WORD' && prev.lower === 'that' && last.lower === 'accepts';
    }

    return false;
  }

  private endsWithContinuationExpressionPhrase(tokens: readonly Token[]): boolean {
    for (const pattern of this.index.endings.get(tokens[tokens.length-1]?.lower??"")??noPatterns) {
      if (
        this.matchesWordSequenceAt(tokens, tokens.length - pattern.words.length, pattern.words)
      ) {
        return true;
      }
    }
    return false;
  }

  private canAcceptNextLine(
    startLine: LexedLine,
    nextLine: LexedLine,
    nextStatement: StatementPhrasePattern
  ): boolean {
    if (
      nextStatement.isBlockCloser ||
      nextStatement.intent === 'ELSE' ||
      nextStatement.intent === 'ELSE_IF'
    ) {
      return false;
    }
    // Same- or outer-indent statement starters begin an independent statement rather than continuing.
    return nextLine.indent > startLine.indent;
  }
}
