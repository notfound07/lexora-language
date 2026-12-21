import { LexoraSyntaxError } from '../core/errors.js';
import type { SourceFile } from '../core/source.js';
import { createLocation, createSpan } from '../core/types.js';
import type { LexedLine, StringInterpolationRawPart, Token, TokenKind } from './tokens.js';

const kindMap: Record<string, TokenKind> = {
  '==': 'EQ_EQ',
  '!=': 'BANG_EQ',
  '>=': 'GTE',
  '<=': 'LTE'
};

const singleCharMap: Record<string, TokenKind> = {
  '+': 'PLUS',
  '-': 'MINUS',
  '*': 'STAR',
  '/': 'SLASH',
  '%': 'PERCENT',
  '>': 'GT',
  '<': 'LT',
  '=': 'EQUALS',
  '(': 'LPAREN',
  ')': 'RPAREN',
  '[': 'LBRACKET',
  ']': 'RBRACKET',
  '{': 'LBRACE',
  '}': 'RBRACE',
  ',': 'COMMA',
  '.': 'DOT',
  ':': 'COLON',
  ';': 'SEMICOLON'
};

function isAsciiDigit(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

function isWordStart(ch: string): boolean {
  const code = ch.charCodeAt(0);
  const lower = code | 32; // ASCII upper and lower case differ by bit 5.
  return (lower >= 97 && lower <= 122) || code === 95;
}

function isWordContinue(ch: string): boolean {
  return isWordStart(ch) || isAsciiDigit(ch);
}

// Use the same identifier rules inside long words without slicing individual characters.
// Non-ASCII code units fall outside this table and end the identifier.
const wordCharacters = Uint8Array.from({length: 128}, (_, code) =>
  Number(isWordContinue(String.fromCharCode(code)))
);

/**
 * Deterministic lexer that tokenizes a SourceFile into logical LexedLine objects.
 * Preserves string contents and identifier casing verbatim and strips # comments.
 */
export class Lexer {
  public tokenize(source: SourceFile): LexedLine[] {
    const result: LexedLine[] = [];
    let lineOffsetBase = 0;

    let totalTokens = 0;
    for (let i = 0; i < source.lines.length; i++) {
      const lineNumber = i + 1;
      const lineText = source.lines[i] ?? '';
      const tokens = this.tokenizeLine(source.filePath, lineNumber, lineText, lineOffsetBase);

      totalTokens += tokens.length;
      if (totalTokens > 500000) throw new LexoraSyntaxError('LEX-SYN-010','File exceeds 500,000 tokens.',tokens[0]?.span);
      if (tokens.length > 0) {
        const indent = this.measureIndent(lineText);
        result.push({
          lineNumber,
          indent,
          rawText: lineText,
          tokens
        });
      }

      lineOffsetBase += lineText.length + 1;
    }

    return result;
  }

  private measureIndent(lineText: string): number {
    let indent = 0;
    for (const ch of lineText) {
      if (ch === ' ') {
        indent += 1;
      } else if (ch === '\t') {
        indent += 4;
      } else {
        break;
      }
    }
    return indent;
  }

  private tokenizeLine(
    filePath: string,
    lineNumber: number,
    lineText: string,
    lineOffsetBase: number,
    startPos = 0,
    endPos = lineText.length,
    inInterpolation = false
  ): Token[] {
    const tokens: Token[] = [];
    let pos = startPos;
    const len = endPos;

    const locAt = (index: number) =>
      createLocation(lineNumber, index + 1, lineOffsetBase + index);

    while (pos < len) {
      const ch = lineText[pos]!;

      // Whitespace
      if (ch === ' ' || ch === '\t') {
        pos += 1;
        continue;
      }

      // Comment (# ... until end of line)
      if (ch === '#') {
        if (inInterpolation) {
          throw new LexoraSyntaxError(
            'LEX-SYN-003',
            "Comments '#' are not allowed inside string interpolation.",
            createSpan(filePath, locAt(pos), locAt(pos + 1)),
            'Place comments on their own line or after the closing string quote.',
            lineText
          );
        }
        break;
      }

      // Possessive 's attached directly after a WORD token (distinct from '...' strings)
      if (ch === "'" && this.hasPossessiveSuffixAt(lineText, pos, len)) {
        const lastTok = tokens[tokens.length - 1];
        if (lastTok && lastTok.kind === 'WORD' && lastTok.span.end.offset - lineOffsetBase === pos) {
          tokens.push({
            kind: 'POSSESSIVE_S',
            lexeme: lineText.slice(pos, pos + 2),
            lower: "'s",
            span: createSpan(filePath, locAt(pos), locAt(pos + 2))
          });
          pos += 2;
          continue;
        }
      }

      // String literal ("..." or '...')
      if (ch === '"' || ch === "'") {
        tokens.push(this.readString(filePath, lineNumber, lineText, lineOffsetBase, pos, len));
        const last = tokens[tokens.length - 1]!;
        pos = last.span.end.offset - lineOffsetBase;
        continue;
      }

      // Number literal (integer or decimal)
      if (isAsciiDigit(ch)) {
        const numToken = this.readNumber(
          filePath,
          lineNumber,
          lineText,
          lineOffsetBase,
          pos,
          len
        );
        tokens.push(numToken);
        pos = numToken.span.end.offset - lineOffsetBase;
        continue;
      }

      // Leading dot followed immediately by digit (.5) is rejected clearly
      if (ch === '.' && pos + 1 < len && isAsciiDigit(lineText[pos + 1]!)) {
        const span = createSpan(filePath, locAt(pos), locAt(pos + 2));
        throw new LexoraSyntaxError(
          'LEX-SYN-004',
          `Invalid number literal starting with '.'.`,
          span,
          `Include a leading zero before the decimal point (for example: '0.${lineText[pos + 1]}').`,
          lineText
        );
      }

      // Word (identifier or keyword)
      if (isWordStart(ch)) {
        const start = pos;
        pos += 1;
        while (pos < len && wordCharacters[lineText.charCodeAt(pos)]) pos += 1;
        const lexeme = lineText.slice(start, pos);
        tokens.push({
          kind: 'WORD',
          lexeme,
          lower: lexeme.toLowerCase(),
          span: createSpan(filePath, locAt(start), locAt(pos))
        });
        continue;
      }

      // Two-character comparison operators
      const twoChar = (ch === '=' || ch === '!' || ch === '>' || ch === '<') && pos + 2 <= len ? lineText.slice(pos, pos + 2) : '';
      if (twoChar === '==' || twoChar === '!=' || twoChar === '>=' || twoChar === '<=') {

        tokens.push({
          kind: kindMap[twoChar]!,
          lexeme: twoChar,
          lower: twoChar,
          span: createSpan(filePath, locAt(pos), locAt(pos + 2))
        });
        pos += 2;
        continue;
      }

      // Single-character operators and punctuation
      // Match sentence marks such as !, ?, … and । after checking operators like !=.
      const singleKind = singleCharMap[ch] ??
        (/[\p{Terminal_Punctuation}…]/u.test(ch) ? 'TERMINATOR' : undefined);
      if (singleKind !== undefined) {
        tokens.push({
          kind: singleKind,
          lexeme: ch,
          lower: ch,
          span: createSpan(filePath, locAt(pos), locAt(pos + 1))
        });
        pos += 1;
        continue;
      }

      // Unsupported character
      const span = createSpan(filePath, locAt(pos), locAt(pos + 1));
      throw new LexoraSyntaxError(
        'LEX-SYN-003',
        `Unexpected character '${ch}'.`,
        span,
        'Remove unsupported symbols or place them inside quotes if they are part of text.',
        lineText
      );
    }

    return tokens;
  }

  private readString(
    filePath: string,
    lineNumber: number,
    lineText: string,
    lineOffsetBase: number,
    startPos: number,
    endBound = lineText.length
  ): Token {
    const quote = lineText[startPos]!;
    let pos = startPos + 1;
    let currentLiteral = '';
    let literalStartPos = pos;
    let hasInterpolation = false;
    const parts: StringInterpolationRawPart[] = [];
    const locAt = (index: number) =>
      createLocation(lineNumber, index + 1, lineOffsetBase + index);

    const flushLiteral = (endIndex: number) => {
      if (currentLiteral.length > 0) {
        parts.push({
          kind: 'text',
          value: currentLiteral,
          span: createSpan(filePath, locAt(literalStartPos), locAt(endIndex))
        });
        currentLiteral = '';
      }
    };

    while (pos < endBound) {
      const ch = lineText[pos]!;
      if (ch === quote) {
        const endPos = pos + 1;
        const lexeme = lineText.slice(startPos, endPos);
        const span = createSpan(filePath, locAt(startPos), locAt(endPos));
        if (!hasInterpolation) {
          return {
            kind: 'STRING',
            lexeme,
            lower: lexeme,
            stringValue: currentLiteral,
            span
          };
        }
        flushLiteral(pos);
        return {
          kind: 'STRING',
          lexeme,
          lower: lexeme,
          interpolationParts: parts,
          span
        };
      }

      if (ch === '\\') {
        if (pos + 1 >= endBound) {
          throw new LexoraSyntaxError(
            'LEX-SYN-001',
            'Unterminated string literal after escape character.',
            createSpan(filePath, locAt(startPos), locAt(pos + 1)),
            `Close the string with ${quote}.`,
            lineText
          );
        }
        const esc = lineText[pos + 1]!;
        if (esc === '$' && pos + 2 < endBound && lineText[pos + 2] === '{') {
          currentLiteral += '${';
          pos += 3;
          continue;
        }
        switch (esc) {
          case '"':
          case "'":
          case '\\':
            currentLiteral += esc;
            break;
          case 'n':
            currentLiteral += '\n';
            break;
          case 't':
            currentLiteral += '\t';
            break;
          default:
            throw new LexoraSyntaxError(
              'LEX-SYN-002',
              `Invalid escape sequence '\\${esc}' inside string literal.`,
              createSpan(filePath, locAt(pos), locAt(pos + 2)),
              'Supported escapes are \\", \\\', \\\\, \\n, \\t, and \\${.',
              lineText
            );
        }
        pos += 2;
        continue;
      }

      if (ch === '$' && pos + 1 < endBound && lineText[pos + 1] === '{') {
        hasInterpolation = true;
        flushLiteral(pos);

        const exprStart = pos + 2;
        const exprEnd = this.scanInterpolationEnd(
          filePath,
          lineNumber,
          lineText,
          lineOffsetBase,
          endBound,
          quote,
          pos,
          exprStart
        );
        const closePos = exprEnd + 1;
        const exprSpan = createSpan(filePath, locAt(pos), locAt(closePos));
        const exprTokens = this.tokenizeLine(
          filePath,
          lineNumber,
          lineText,
          lineOffsetBase,
          exprStart,
          exprEnd,
          true
        );

        if (exprTokens.length === 0) {
          throw new LexoraSyntaxError(
            'LEX-SYN-010',
            "Empty expression inside string interpolation '${}'.",
            exprSpan,
            "Place a Lexora expression inside '${ ... }' (for example: 'Hello, ${name}').",
            lineText
          );
        }

        parts.push({
          kind: 'expr',
          tokens: exprTokens,
          span: exprSpan
        });
        pos = closePos;
        literalStartPos = pos;
        continue;
      }

      currentLiteral += ch;
      pos += 1;
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-001',
      'Unterminated string literal.',
      createSpan(filePath, locAt(startPos), locAt(endBound)),
      `Add a closing ${quote} before the end of the line.`,
      lineText
    );
  }

  private scanInterpolationEnd(
    filePath: string,
    lineNumber: number,
    lineText: string,
    lineOffsetBase: number,
    endBound: number,
    outerQuote: string,
    markerStart: number,
    exprStart: number
  ): number {
    const locAt = (index: number) =>
      createLocation(lineNumber, index + 1, lineOffsetBase + index);
    let scan = exprStart;
    let braceDepth = 1;

    while (scan < endBound) {
      const c = lineText[scan]!;
      if (c === outerQuote) {
        throw new LexoraSyntaxError(
          'LEX-SYN-010',
          "Unclosed string interpolation '${...}' before end of string.",
          createSpan(filePath, locAt(markerStart), locAt(scan + 1)),
          `Add '}' to close '\${...' before ending the string with ${outerQuote}.`,
          lineText
        );
      }
      if (c === "'" && this.isWordPossessiveAt(lineText, scan, exprStart, endBound)) {
        scan += 2;
        continue;
      }
      if (c === '"' || c === "'") {
        scan = this.skipInnerQuotedString(
          filePath,
          lineNumber,
          lineText,
          lineOffsetBase,
          endBound,
          scan
        );
        continue;
      }
      if (c === '{') {
        braceDepth += 1;
        scan += 1;
        continue;
      }
      if (c === '}') {
        braceDepth -= 1;
        if (braceDepth === 0) {
          return scan;
        }
        scan += 1;
        continue;
      }
      scan += 1;
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-010',
      "Unterminated string interpolation '${...}'.",
      createSpan(filePath, locAt(markerStart), locAt(endBound)),
      `Add '}' and a closing ${outerQuote} to finish the string.`,
      lineText
    );
  }

  private skipInnerQuotedString(
    filePath: string,
    lineNumber: number,
    lineText: string,
    lineOffsetBase: number,
    endBound: number,
    startPos: number
  ): number {
    const innerQuote = lineText[startPos]!;
    const locAt = (index: number) =>
      createLocation(lineNumber, index + 1, lineOffsetBase + index);
    let scan = startPos + 1;

    while (scan < endBound) {
      const ch = lineText[scan]!;
      if (ch === innerQuote) {
        return scan + 1;
      }
      if (ch === '\\') {
        if (scan + 1 >= endBound) {
          throw new LexoraSyntaxError(
            'LEX-SYN-001',
            'Unterminated string literal inside interpolation.',
            createSpan(filePath, locAt(startPos), locAt(scan + 1)),
            `Close the nested string with ${innerQuote}.`,
            lineText
          );
        }
        scan += 2;
        continue;
      }
      scan += 1;
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-001',
      'Unterminated string literal inside interpolation.',
      createSpan(filePath, locAt(startPos), locAt(endBound)),
      `Close the nested string with ${innerQuote}.`,
      lineText
    );
  }

  private hasPossessiveSuffixAt(lineText: string, pos: number, endBound: number): boolean {
    if (lineText[pos] !== "'" || pos + 1 >= endBound) {
      return false;
    }
    const nextCh = lineText[pos + 1]!;
    if (nextCh !== 's' && nextCh !== 'S') {
      return false;
    }
    return pos + 2 >= endBound || !isWordContinue(lineText[pos + 2]!);
  }

  private isWordPossessiveAt(
    lineText: string,
    pos: number,
    wordSearchStart: number,
    endBound: number
  ): boolean {
    if (!this.hasPossessiveSuffixAt(lineText, pos, endBound) || pos <= wordSearchStart) {
      return false;
    }
    if (!isWordContinue(lineText[pos - 1]!)) {
      return false;
    }
    let wordStart = pos - 1;
    while (wordStart > wordSearchStart && isWordContinue(lineText[wordStart - 1]!)) {
      wordStart -= 1;
    }
    return isWordStart(lineText[wordStart]!);
  }

  private readNumber(
    filePath: string,
    lineNumber: number,
    lineText: string,
    lineOffsetBase: number,
    startPos: number,
    endBound = lineText.length
  ): Token {
    let pos = startPos;
    const len = endBound;
    const locAt = (index: number) =>
      createLocation(lineNumber, index + 1, lineOffsetBase + index);

    while (pos < len && isAsciiDigit(lineText[pos]!)) {
      pos += 1;
    }

    let isDecimal = false;
    if (pos + 1 < len && lineText[pos] === '.' && isAsciiDigit(lineText[pos + 1]!)) {
      isDecimal = true;
      pos += 1;
      while (pos < len && isAsciiDigit(lineText[pos]!)) {
        pos += 1;
      }
    }

    // Reject numbers fused directly to letters like `123abc`
    if (pos < len && isWordStart(lineText[pos]!)) {
      let badEnd = pos + 1;
      while (badEnd < len && isWordContinue(lineText[badEnd]!)) {
        badEnd += 1;
      }
      const badLexeme = lineText.slice(startPos, badEnd);
      throw new LexoraSyntaxError(
        'LEX-SYN-004',
        `Invalid number or identifier '${badLexeme}'.`,
        createSpan(filePath, locAt(startPos), locAt(badEnd)),
        'Identifiers must start with a letter or underscore, or separate numbers and words with a space.',
        lineText
      );
    }

    const lexeme = lineText.slice(startPos, pos);
    const numericValue = Number(lexeme);
    const span = createSpan(filePath, locAt(startPos), locAt(pos));

    if (!isDecimal && !Number.isSafeInteger(numericValue)) {
      throw new LexoraSyntaxError(
        'LEX-SYN-004',
        `Integer literal '${lexeme}' is outside the safe integer range.`,
        span,
        'Use a smaller integer or write the value as a decimal.',
        lineText
      );
    }

    if (isDecimal && !Number.isFinite(numericValue)) {
      throw new LexoraSyntaxError(
        'LEX-SYN-004',
        `Decimal literal '${lexeme}' is out of finite numeric range.`,
        span,
        'Use a smaller decimal value.',
        lineText
      );
    }

    return {
      kind: isDecimal ? 'DECIMAL' : 'INTEGER',
      lexeme,
      lower: lexeme,
      numericValue,
      span
    };
  }
}
