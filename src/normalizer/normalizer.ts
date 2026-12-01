import { LexoraSyntaxError } from '../core/errors.js';
import type { SourceSpan } from '../core/types.js';
import { mergeSpans } from '../core/types.js';
import type { LexedLine, Token } from '../lexer/tokens.js';
import {
  DEFAULT_PHRASE_REGISTRY,
  PhraseRegistry,
  type ExpressionPhraseKind,
  type StatementIntent,
  type StatementPhrasePattern
} from './phrase-registry.js';

export type NormalizedToken =
  | {
      readonly kind: 'RAW';
      readonly token: Token;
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
  readonly intent: StatementIntent;
  readonly headerSpan: SourceSpan;
  readonly tokens: readonly NormalizedToken[];
}

/**
 * Normalizes recognized controlled-English instruction and expression phrases
 * while preserving all string literals and user identifiers untouched.
 */
export class SentenceNormalizer {
  private readonly registry: PhraseRegistry;

  constructor(registry: PhraseRegistry = DEFAULT_PHRASE_REGISTRY) {
    this.registry = registry;
  }

  public normalize(lines: readonly LexedLine[]): NormalizedLine[] {
    return lines.map((line) => this.normalizeLine(line));
  }

  public normalizeLine(line: LexedLine): NormalizedLine {
    const rawTokens = [...line.tokens];

    // Strip at most one optional trailing sentence period outside strings.
    const lastToken = rawTokens[rawTokens.length - 1];
    if (lastToken && lastToken.kind === 'DOT') {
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

    const matchedStatement = this.matchStatementPhrase(rawTokens);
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
      throw this.buildUnknownPhraseError(rawTokens, line.rawText);
    }

    const headerTokens = rawTokens.slice(0, matchedStatement.words.length);
    const headerSpan = mergeSpans(headerTokens[0]!.span, headerTokens[headerTokens.length - 1]!.span);
    const bodyTokens = rawTokens.slice(matchedStatement.words.length);

    // Strip optional trailing ':' ONLY on block header statements.
    const trailing = bodyTokens[bodyTokens.length - 1];
    if (trailing && trailing.kind === 'COLON' && matchedStatement.isBlockHeader) {
      bodyTokens.pop();
    }

    const normalizedBody = this.normalizeBodyTokens(
      matchedStatement.intent,
      bodyTokens
    );

    return {
      lineNumber: line.lineNumber,
      indent: line.indent,
      rawText: line.rawText,
      intent: matchedStatement.intent,
      headerSpan,
      tokens: normalizedBody
    };
  }

  private matchStatementPhrase(tokens: readonly Token[]): StatementPhrasePattern | undefined {
    for (const pattern of this.registry.statementPhrases) {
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
    for (const hint of this.registry.unsupportedHints) {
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

    // Helpful hint for assignment like `x = 5`
    if (tokens.some((t) => t.kind === 'EQUALS')) {
      const eqTok = tokens.find((t) => t.kind === 'EQUALS')!;
      return new LexoraSyntaxError(
        'LEX-SYN-011',
        "Lexora does not use '=' for variable assignment or comparison.",
        eqTok.span,
        "Use 'Remember <name> as <value>' to create a variable, 'Set <name> to <value>' to update it, or 'is' for equality.",
        rawText
      );
    }

    const first = tokens[0]!;
    return new LexoraSyntaxError(
      'LEX-SYN-005',
      `Unrecognized instruction starting with '${first.lexeme}'.`,
      first.span,
      "Start statements with recognized verbs such as 'Say', 'Remember', 'Set', 'Add', 'If', 'Repeat', 'For each', 'Create a function called', 'Run', or 'Return'.",
      rawText
    );
  }

  /**
   * Preserves identifier segments verbatim while normalizing expression segments.
   */
  private normalizeBodyTokens(
    intent: StatementIntent,
    tokens: readonly Token[]
  ): NormalizedToken[] {
    switch (intent) {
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

      case 'FOR_EACH_START':
        return this.normalizeIdentBeforeDelimiter(tokens, 'in');

      case 'FUNC_DECL':
      case 'END_IF':
      case 'END_REPEAT':
      case 'END_FOR':
      case 'END_FUNC':
      case 'ELSE':
        // Declaration identifier/parameter slots and empty block closers remain raw tokens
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

      case 'OUTPUT':
      case 'RETURN':
        return this.normalizeExpressionTokens(tokens);
    }
  }

  private normalizeIdentBeforeDelimiter(
    tokens: readonly Token[],
    delimiterWord: string
  ): NormalizedToken[] {
    const idx = this.findTopLevelWord(tokens, delimiterWord);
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
      } else if (
        parenDepth === 0 &&
        bracketDepth === 0 &&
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
    for (const pattern of this.registry.expressionPhrases) {
      if (startIndex + pattern.words.length > tokens.length) {
        continue;
      }
      let matches = true;
      for (let offset = 0; offset < pattern.words.length; offset++) {
        const tok = tokens[startIndex + offset]!;
        if (tok.kind !== 'WORD' || tok.lower !== pattern.words[offset]) {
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
}
