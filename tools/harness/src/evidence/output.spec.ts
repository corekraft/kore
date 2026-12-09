import { describe, expect, it } from "vitest";
import {
  FULL_OUTPUT_LIMIT,
  RUN_LINES,
  inlineCode,
  mermaid,
  renderOutput,
} from "./output.js";

const numbered = (count: number, width = 0): string =>
  Array.from(
    { length: count },
    (_, i) => `line ${i + 1}${"x".repeat(width)}`,
  ).join("\n");

describe("renderOutput shows one run's output in a fenced block", () => {
  it("keeps the run to 60 lines", () => {
    expect(RUN_LINES).toBe(60);
  });

  it("shows short output whole, with no collapsed block", () => {
    expect(renderOutput("one\ntwo\n")).toBe("```text\none\ntwo\n```");
  });

  it("drops terminal color codes, as escape bytes or as their ^[ caret text, and keeps every other character", () => {
    expect(
      renderOutput(
        "\u001b[1m\u001b[46m RUN \u001b[49m\u001b[22m v5\n^[[31m×^[[39m failed ^[[2m(^[[22m3 ms^[[0m\n^[ [x] stays\n",
      ),
    ).toBe("```text\n RUN  v5\n× failed (3 ms\n^[ [x] stays\n```");
  });

  it("keeps an escape byte that does not start a color code", () => {
    expect(renderOutput("a\u001b[2Kb\u001bc\n")).toBe(
      "```text\na\u001b[2Kb\u001bc\n```",
    );
  });

  it("says so when the run printed nothing", () => {
    expect(renderOutput("")).toBe("(no output)");
  });

  it("cuts output past 60 lines to its last 60, with the full output collapsed", () => {
    const full = numbered(61);
    const shown = Array.from({ length: 60 }, (_, i) => `line ${i + 2}`).join(
      "\n",
    );
    expect(renderOutput(full)).toBe(
      `Showing the last 60 of 61 lines.\n\n\`\`\`text\n${shown}\n\`\`\`\n\n<details>\n<summary>Full output, 61 lines</summary>\n\n\`\`\`text\n${full}\n\`\`\`\n\n</details>`,
    );
  });

  it("leaves the full output out when it is too long to collapse", () => {
    const full = numbered(61, 400);
    expect(full.length).toBeGreaterThan(FULL_OUTPUT_LIMIT);
    expect(renderOutput(full)).toBe(
      `Showing the last 60 of 61 lines. The full output is over ${FULL_OUTPUT_LIMIT} characters, so only these lines are shown.\n\n\`\`\`text\n${Array.from({ length: 60 }, (_, i) => `line ${i + 2}${"x".repeat(400)}`).join("\n")}\n\`\`\``,
    );
  });

  it("fences with more backticks than the output holds", () => {
    expect(renderOutput("```\ncode\n```\n")).toBe(
      "````text\n```\ncode\n```\n````",
    );
  });
});

describe("inlineCode quotes a command in Markdown", () => {
  it("wraps plain text in one backtick", () => {
    expect(inlineCode("npm test")).toBe("`npm test`");
  });

  it("uses a longer delimiter when the text holds a backtick", () => {
    expect(inlineCode("echo `x`")).toBe("`` echo `x` ``");
  });
});

describe("mermaid writes a diagram as given, in a mermaid block", () => {
  it("fences the diagram with its text unchanged", () => {
    expect(mermaid("graph TD\n  A --> B\n")).toBe(
      "```mermaid\ngraph TD\n  A --> B\n```",
    );
  });

  it("passes text it does not understand through, unparsed", () => {
    expect(mermaid("not mermaid at all\n")).toBe(
      "```mermaid\nnot mermaid at all\n```",
    );
  });

  it("fences with more backticks than the diagram holds", () => {
    expect(mermaid('A["```"] --> B\n')).toBe(
      '````mermaid\nA["```"] --> B\n````',
    );
  });

  it("writes a diagram that already sits in one mermaid fence with exactly one fence", () => {
    expect(mermaid("```mermaid\ngraph TD\n  A --> B\n```\n")).toBe(
      "```mermaid\ngraph TD\n  A --> B\n```",
    );
  });

  it("writes a pre-fenced diagram once, whatever width its own fence was", () => {
    expect(mermaid("````mermaid\ngraph TD\n  A --> B\n````\n")).toBe(
      "```mermaid\ngraph TD\n  A --> B\n```",
    );
  });

  it("keeps a backtick inside a pre-fenced diagram by widening the one fence", () => {
    expect(mermaid('```mermaid\nA["```"] --> B\n```\n')).toBe(
      '````mermaid\nA["```"] --> B\n````',
    );
  });

  it("passes a file of two fenced blocks through as given, since it is not one block", () => {
    expect(mermaid("```mermaid\nA\n```\n```mermaid\nB\n```\n")).toBe(
      "````mermaid\n```mermaid\nA\n```\n```mermaid\nB\n```\n````",
    );
  });
});
