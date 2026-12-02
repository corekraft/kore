export type SplitResult = { statements: string[] } | { error: string };

type Piece = { error: string } | { text: string; next: number; ends: boolean };

const DOLLAR_QUOTE = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y;

export function splitStatements(text: string): SplitResult {
  const statements: string[] = [];
  let current = "";
  let index = 0;
  while (index < text.length) {
    const piece = readPiece(text, index);
    if ("error" in piece) {
      return piece;
    }
    if (piece.ends) {
      pushStatement(statements, current);
      current = "";
    } else {
      current += piece.text;
    }
    index = piece.next;
  }
  pushStatement(statements, current);
  return { statements };
}

function readPiece(text: string, index: number): Piece {
  return (
    readComment(text, index) ??
    readLiteral(text, index) ??
    readDollarQuote(text, index) ?? {
      text: text[index] ?? "",
      next: index + 1,
      ends: text[index] === ";",
    }
  );
}

function readComment(text: string, index: number): Piece | undefined {
  if (text[index] === "-" && text[index + 1] === "-") {
    const end = text.indexOf("\n", index);
    return { text: " ", next: end === -1 ? text.length : end, ends: false };
  }
  if (text[index] === "/" && text[index + 1] === "*") {
    const end = blockCommentEnd(text, index);
    return end === undefined
      ? { error: "an unterminated block comment" }
      : { text: " ", next: end, ends: false };
  }
  return undefined;
}

function readLiteral(text: string, index: number): Piece | undefined {
  if (text[index] === "'") {
    if (isEscapePrefix(text, index)) {
      return {
        error: "an E'' escape string, which the classifier does not read",
      };
    }
    return maskedLiteral(text, index, "'", "'?'");
  }
  if (text[index] === '"') {
    return maskedLiteral(text, index, '"', '"?"');
  }
  return undefined;
}

function maskedLiteral(
  text: string,
  index: number,
  quote: "'" | '"',
  mask: string,
): Piece {
  const end = closingQuote(text, index, quote);
  if (end === undefined) {
    return {
      error:
        quote === "'"
          ? "an unterminated string literal"
          : "an unterminated quoted identifier",
    };
  }
  return { text: mask, next: end + 1, ends: false };
}

function readDollarQuote(text: string, index: number): Piece | undefined {
  if (text[index] !== "$" || isIdentifierChar(text[index - 1])) {
    return undefined;
  }
  DOLLAR_QUOTE.lastIndex = index;
  return DOLLAR_QUOTE.test(text)
    ? { error: "a dollar-quoted body, which the classifier does not read" }
    : undefined;
}

function pushStatement(statements: string[], text: string): void {
  const trimmed = text.trim();
  if (trimmed !== "") {
    statements.push(trimmed);
  }
}

function blockCommentEnd(text: string, start: number): number | undefined {
  let depth = 0;
  let index = start;
  while (index < text.length) {
    if (text[index] === "/" && text[index + 1] === "*") {
      depth++;
      index += 2;
    } else if (text[index] === "*" && text[index + 1] === "/") {
      depth--;
      index += 2;
      if (depth === 0) {
        return index;
      }
    } else {
      index++;
    }
  }
  return undefined;
}

function closingQuote(
  text: string,
  start: number,
  quote: "'" | '"',
): number | undefined {
  let index = start + 1;
  while (index < text.length) {
    if (text[index] === quote) {
      if (text[index + 1] === quote) {
        index += 2;
        continue;
      }
      return index;
    }
    index++;
  }
  return undefined;
}

function isEscapePrefix(text: string, quoteIndex: number): boolean {
  const prefix = text[quoteIndex - 1];
  return (
    (prefix === "E" || prefix === "e") &&
    !isIdentifierChar(text[quoteIndex - 2])
  );
}

function isIdentifierChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_$]/.test(char);
}
