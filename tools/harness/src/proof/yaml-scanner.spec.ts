import { describe, expect, it } from "vitest";
import { isBlank, isInline, Scanner, unquote, UNREAD } from "./yaml-scanner.js";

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
    const scan = new Scanner(text);

    expect(scan.lineEnd(0)).toBe(4);
    expect(scan.nextLine(0)).toBe(5);
    expect(scan.nextLine(10)).toBe(11);
  });

  it("counts the columns before a position on its own line", () => {
    expect(new Scanner(text).column(7)).toBe(2);
    expect(new Scanner(text).column(11)).toBe(0);
  });

  it("skips blank and comment-only lines to the first content character", () => {
    expect(new Scanner(text).skipTrivia(5)).toBe(11);
  });

  it("recognises a document marker only at column zero, followed by a blank", () => {
    const scan = new Scanner("---\nx\na---\n--- y\n");

    expect(scan.markerAt(0)).toBe(true);
    expect(scan.markerAt(6)).toBe(false);
    expect(scan.markerAt(11)).toBe(true);
  });
});

describe("yaml scanner: quoted and plain scalars", () => {
  it("ends a double-quoted scalar at its closing quote, skipping an escaped quote", () => {
    expect(new Scanner('"a\\"b" x').quotedEnd(0)).toBe(6);
  });

  it("ends a single-quoted scalar at its closing quote, skipping a doubled quote", () => {
    expect(new Scanner("'it''s' x").quotedEnd(0)).toBe(7);
  });

  it("refuses a quoted scalar that never closes, naming the cause", () => {
    expect(() => new Scanner('"abc').quotedEnd(0)).toThrow(
      /has a quoted scalar with no closing quote/,
    );
  });

  it("ends a plain scalar before a comment and before its trailing blanks", () => {
    expect(new Scanner("value # c").plainEndOnLine(0)).toBe(5);
  });
});

describe("yaml scanner: refusals", () => {
  it("names the line, counted within the object, the cause, and the remedy", () => {
    expect(() => new Scanner("a\nb\n").fail(2, "uses an anchor")).toThrow(
      /^line 2 uses an anchor, counted within this object, which the rehearsal cannot compare\. Nothing was recorded\. .*extend the reader/,
    );
  });
});
