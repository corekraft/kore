import { describe, expect, it } from "vitest";
import {
  execGlobQualifier,
  rawSegments,
  rawWords,
  singleQuotedAt,
} from "./guard-shell-words.js";

const quotedText = (command: string): string => {
  const flags = singleQuotedAt(command);
  return command
    .split("")
    .filter((_, at) => flags[at] === true)
    .join("");
};

describe("singleQuotedAt: the characters that single quotes hold", () => {
  it.each([
    ["echo 'a $(b)' c", "a $(b)"],
    ["echo 'a' 'b $(c)'", "ab $(c)"],
    ["echo $'a $(b)'", "a $(b)"],
    ['echo "it\'s $(b)"', ""],
    ["echo \\'$(b)", ""],
    ["# it's\necho $(b)", ""],
    ["echo 'a' $(b)", "a"],
  ])("holds %j as the text %j", (command, held) => {
    expect(quotedText(command)).toBe(held);
  });
});

describe("rawWords", () => {
  it("notes an unquoted glob and an unquoted leading =, but not a quoted glob", () => {
    expect(rawWords("echo *.ts 'a*' =x")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "*.ts", glob: true, equals: false },
      { text: "a*", glob: false, equals: false },
      { text: "=x", glob: false, equals: true },
    ]);
  });

  it("keeps a special parameter such as $? as one word", () => {
    expect(rawWords("echo $?")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "$?", glob: false, equals: false },
    ]);
  });

  it("keeps a glob inside an ANSI-C $'...' word quoted, past an escaped apostrophe", () => {
    expect(rawWords("echo $'it\\'s *.lock'")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "it's *.lock", glob: false, equals: false },
    ]);
  });

  it("still notes a glob that follows an ANSI-C $'...' word outside its quotes", () => {
    expect(rawWords("echo $'done' *.lock")).toEqual([
      { text: "echo", glob: false, equals: false },
      { text: "done", glob: false, equals: false },
      { text: "*.lock", glob: true, equals: false },
    ]);
  });

  it("keeps an escaped quote inside double quotes, and an escaped glob outside them as text", () => {
    expect(rawWords('"a\\"b"')).toEqual([
      { text: 'a"b', glob: false, equals: false },
    ]);
    expect(rawWords("a\\*")).toEqual([
      { text: "a*", glob: false, equals: false },
    ]);
  });

  it("reads a trailing backslash as nothing, and a lone = followed by a space as plain text", () => {
    expect(rawWords("a\\")).toEqual([
      { text: "a", glob: false, equals: false },
    ]);
    expect(rawWords("a = b")).toEqual([
      { text: "a", glob: false, equals: false },
      { text: "=", glob: false, equals: false },
      { text: "b", glob: false, equals: false },
    ]);
  });
});

describe("rawSegments", () => {
  it("groups raw words by the segment they belong to", () => {
    const texts = rawSegments("a | b; c").map((segment) =>
      segment.map((word) => word.text),
    );
    expect(texts).toEqual([["a"], ["b"], ["c"]]);
  });
});

describe("execGlobQualifier", () => {
  it("finds a glob qualifier that evaluates a string, e:'...':", () => {
    expect(execGlobQualifier("ls *(e:'rm -rf /':)")).toBe("*(e:'rm -rf /':)");
  });

  it("finds a glob qualifier that calls a function, +name", () => {
    expect(execGlobQualifier("ls *(+func)")).toBe("*(+func)");
  });

  it("ignores a substitution, and a qualifier inside quotes", () => {
    expect(execGlobQualifier("echo $(whoami)")).toBeUndefined();
    expect(execGlobQualifier("echo 'x(e:1)'")).toBeUndefined();
  });

  it("finds no qualifier at the very start of a command", () => {
    expect(execGlobQualifier("(e:x)")).toBeUndefined();
  });
});
