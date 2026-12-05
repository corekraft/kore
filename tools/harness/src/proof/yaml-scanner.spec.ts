import { describe, expect, it } from "vitest";
import { isBlank, isInline, Scanner, unquote, UNREAD } from "./yaml-scanner.js";

class Probe extends Scanner {
  lineEndOf(at: number): number {
    return this.lineEnd(at);
  }

  nextLineOf(at: number): number {
    return this.nextLine(at);
  }

  columnOf(at: number): number {
    return this.column(at);
  }

  triviaOf(from: number): number {
    return this.skipTrivia(from);
  }

  isMarker(at: number): boolean {
    return this.markerAt(at);
  }

  closeOf(at: number): number {
    return this.quotedEnd(at);
  }

  plainOf(from: number): number {
    return this.plainEndOnLine(from);
  }

  failWith(at: number, what: string): never {
    this.fail(at, what);
  }
}

describe("yaml scanner: whitespace and keys", () => {
  it("counts a space or a tab as inline, and a line break as blank but not inline", () => {
    expect(isInline(" ")).toBe(true);
    expect(isInline("\t")).toBe(true);
    expect(isInline("\n")).toBe(false);
    expect(isBlank("\n")).toBe(true);
    expect(isBlank("")).toBe(true);
    expect(isBlank("x")).toBe(false);
  });

  it("unquotes a double-quoted or single-quoted key, and trims a plain one", () => {
    expect(unquote('"checksum/secret"')).toBe("checksum/secret");
    expect(unquote("'it''s'")).toBe("it's");
    expect(unquote("  plain  ")).toBe("plain");
  });

  it("names the indicators the reader refuses, and the reason for each", () => {
    expect(UNREAD.get("&")).toBe("an anchor");
    expect(UNREAD.get("!")).toBe("a tag");
    expect(UNREAD.get("x")).toBeUndefined();
  });
});

describe("yaml scanner: lines, columns and trivia", () => {
  const text = "a: 1\n  # c\nb: 2\n";

  it("ends a line at its line break and starts the next line after it", () => {
    const probe = new Probe(text);

    expect(probe.lineEndOf(0)).toBe(4);
    expect(probe.nextLineOf(0)).toBe(5);
    expect(probe.nextLineOf(10)).toBe(11);
  });

  it("counts the columns before a position on its own line", () => {
    expect(new Probe(text).columnOf(7)).toBe(2);
    expect(new Probe(text).columnOf(11)).toBe(0);
  });

  it("skips blank and comment-only lines to the first content character", () => {
    expect(new Probe(text).triviaOf(5)).toBe(11);
  });

  it("recognises a document marker only at column zero, followed by a blank", () => {
    const probe = new Probe("---\nx\na---\n--- y\n");

    expect(probe.isMarker(0)).toBe(true);
    expect(probe.isMarker(6)).toBe(false);
    expect(probe.isMarker(11)).toBe(true);
  });
});

describe("yaml scanner: quoted and plain scalars", () => {
  it("ends a double-quoted scalar at its closing quote, skipping an escaped quote", () => {
    expect(new Probe('"a\\"b" x').closeOf(0)).toBe(6);
  });

  it("ends a single-quoted scalar at its closing quote, skipping a doubled quote", () => {
    expect(new Probe("'it''s' x").closeOf(0)).toBe(7);
  });

  it("refuses a quoted scalar that never closes, naming the cause", () => {
    expect(() => new Probe('"abc').closeOf(0)).toThrow(
      /has a quoted scalar with no closing quote/,
    );
  });

  it("ends a plain scalar before a comment and before its trailing blanks", () => {
    expect(new Probe("value # c").plainOf(0)).toBe(5);
  });
});

describe("yaml scanner: refusals", () => {
  it("names the line, counted within the object, the cause, and the remedy", () => {
    expect(() => new Probe("a\nb\n").failWith(2, "uses an anchor")).toThrow(
      /^line 2 uses an anchor, counted within this object, which the rehearsal cannot compare\. Nothing was recorded\. .*extend the reader/,
    );
  });
});
