import { describe, expect, it } from "vitest";
import { checkSte } from "./check.js";

const words = (count: number) =>
  Array.from({ length: count }, (_, index) => `word${index}`).join(" ");

const rulesOf = (text: string) => checkSte(text).map((found) => found.rule);

describe("checkSte: length", () => {
  it("passes short active sentences", () => {
    expect(
      checkSte("The judge merges the change. It records the event.\n"),
    ).toEqual([]);
  });

  it("flags a descriptive sentence longer than 25 words, on its line", () => {
    const found = checkSte(`Intro line.\n\n${words(26)}.\n`);

    expect(found).toEqual([
      expect.objectContaining({ line: 3, rule: "sentence-length" }),
    ]);
    expect(found[0]?.message).toContain("26 words");
    expect(found[0]?.message).toContain("25");
  });

  it("allows a descriptive sentence of exactly 25 words", () => {
    expect(checkSte(`${words(25)}.\n`)).toEqual([]);
  });

  it("holds a numbered step to the procedural limit of 20 words", () => {
    expect(rulesOf(`1. ${words(21)}.\n`)).toEqual(["sentence-length"]);
    expect(rulesOf(`1. ${words(20)}.\n`)).toEqual([]);
  });

  it("flags a paragraph of more than six sentences", () => {
    const paragraph = Array.from({ length: 7 }, () => "Run the check.").join(
      " ",
    );

    expect(rulesOf(`${paragraph}\n`)).toEqual(["paragraph-length"]);
  });

  it("treats each list item as its own paragraph", () => {
    const items = Array.from({ length: 7 }, () => "- Run the check.").join(
      "\n",
    );

    expect(checkSte(`${items}\n`)).toEqual([]);
  });
});

describe("checkSte: voice and words", () => {
  it("flags the passive voice", () => {
    expect(rulesOf("The change was merged by the judge.\n")).toEqual([
      "passive-voice",
    ]);
    expect(rulesOf("The brief is written first.\n")).toEqual(["passive-voice"]);
  });

  it("does not read a hyphenated adjective as the passive voice", () => {
    expect(checkSte("The check is read-only. It is well-known.\n")).toEqual([]);
  });

  it("flags an unapproved word and names its approved alternative", () => {
    const found = checkSte("Utilize the tool in order to start.\n");

    expect(found.map((item) => item.message)).toEqual([
      expect.stringContaining('use "use"'),
      expect.stringContaining('use "to"'),
    ]);
  });
});

describe("checkSte: Markdown", () => {
  it("does not check code, headings, tables, front matter or link targets", () => {
    const text = [
      "---",
      `summary: ${words(40)}.`,
      "---",
      `# ${words(30)}`,
      "```",
      `${words(30)} was utilized.`,
      "```",
      `| ${words(30)} |`,
      "Read [the guide](https://example.com/was/utilized/approximately).",
      "Run `harness ste check --json brief.md` now.",
      "",
    ].join("\n");

    expect(checkSte(text)).toEqual([]);
  });

  it("counts an inline code span as one word", () => {
    expect(rulesOf(`${words(24)} \`a b c d e f\`.\n`)).toEqual([]);
  });

  it("joins wrapped lines into one sentence and reports its first line", () => {
    const found = checkSte(`Intro.\n\n${words(13)}\n${words(13)}.\n`);

    expect(found).toEqual([
      expect.objectContaining({ line: 3, rule: "sentence-length" }),
    ]);
  });
});
