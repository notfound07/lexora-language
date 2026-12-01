import { LexoraSyntaxError } from '../core/errors.js';
import type { SourceFile } from '../core/source.js';
import { createLocation, createSpan } from '../core/types.js';
import type { LexedLine, Token, TokenKind } from './tokens.js';

function isAsciiDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isWordStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isWordContinue(ch: string): boolean {
  return isWordStart(ch) || isAsciiDigit(ch);
}

/**
 * Deterministic lexer that tokenizes a SourceFile into logical LexedLine objects.
 * Preserves string contents and identifier casing verbatim and strips # comments.
 */
export class Lexer {
  public tokenize(source: SourceFile): LexedLine[] {
    const result: LexedLine[] = [];
    let lineOffsetBase = 0;

    for (let i = 0; i < source.lines.length; i++) {
      const lineNumber = i + 1;
      const lineText = source.lines[i] ?? '';
      const tokens = this.tokenizeLine(source.filePath, lineNumber, lineText, lineOffsetBase);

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
    lineOffsetBase: number
  ): Token[] {
    const tokens: Token[] = [];
    let pos = 0;
    const len = lineText.length;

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
        break;
      }

      // String literal ("..." or '...')
      if (ch === '"' || ch === "'") {
        tokens.push(this.readString(filePath, lineNumber, lineText, lineOffsetBase, pos));
        const last = tokens[tokens.length - 1]!;
        pos = last.span.end.offset - lineOffsetBase;
        continue;
      }

      // Number literal (integer or decimal)
      if (isAsciiDigit(ch)) {
        const numToken = this.readNumber(filePath, lineNumber, lineText, lineOffsetBase, pos);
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
        while (pos < len && isWordContinue(lineText[pos]!)) {
          pos += 1;
        }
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
      const twoChar = lineText.slice(pos, pos + 2);
      if (twoChar === '==' || twoChar === '!=' || twoChar === '>=' || twoChar === '<=') {
        const kindMap: Record<string, TokenKind> = {
          '==': 'EQ_EQ',
          '!=': 'BANG_EQ',
          '>=': 'GTE',
          '<=': 'LTE'
        };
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

      const singleKind = singleCharMap[ch];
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
    startPos: number
  ): Token {
    const quote = lineText[startPos]!;
    let pos = startPos + 1;
    let value = '';
    const locAt = (index: number) =>
      createLocation(lineNumber, index + 1, lineOffsetBase + index);

    while (pos < lineText.length) {
      const ch = lineText[pos]!;
      if (ch === quote) {
        const endPos = pos + 1;
        const lexeme = lineText.slice(startPos, endPos);
        return {
          kind: 'STRING',
          lexeme,
          lower: lexeme,
          stringValue: value,
          span: createSpan(filePath, locAt(startPos), locAt(endPos))
        };
      }

      if (ch === '\\') {
        if (pos + 1 >= lineText.length) {
          throw new LexoraSyntaxError(
            'LEX-SYN-001',
            'Unterminated string literal after escape character.',
            createSpan(filePath, locAt(startPos), locAt(pos + 1)),
            `Close the string with ${quote}.`,
            lineText
          );
        }
        const esc = lineText[pos + 1]!;
        switch (esc) {
          case '"':
          case "'":
          case '\\':
            value += esc;
            break;
          case 'n':
            value += '\n';
            break;
          case 't':
            value += '\t';
            break;
          default:
            throw new LexoraSyntaxError(
              'LEX-SYN-002',
              `Invalid escape sequence '\\${esc}' inside string literal.`,
              createSpan(filePath, locAt(pos), locAt(pos + 2)),
              'Supported escapes are \\", \\\', \\\\, \\n, and \\t.',
              lineText
            );
        }
        pos += 2;
        continue;
      }

      value += ch;
      pos += 1;
    }

    throw new LexoraSyntaxError(
      'LEX-SYN-001',
      'Unterminated string literal.',
      createSpan(filePath, locAt(startPos), locAt(lineText.length)),
      `Add a closing ${quote} before the end of the line.`,
      lineText
    );
  }

  private readNumber(
    filePath: string,
    lineNumber: number,
    lineText: string,
    lineOffsetBase: number,
    startPos: number
  ): Token {
    let pos = startPos;
    const len = lineText.length;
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
