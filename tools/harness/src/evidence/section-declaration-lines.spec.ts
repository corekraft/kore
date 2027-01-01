import { describe, expect, it, vi } from "vitest";
import { digestOf, sectionIn, spliceSection } from "./section.js";

vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

const SECTION =
  "## Evidence\n\nHead: `0123456789abcdef`\n\n### Proof\n\nNo test file changed.\n";
const SAFETY = "Safety pattern: no-behaviour-change";

function bodyWith(declaration: readonly string[]): string {
  return ["Summary of the change.", "", ...declaration, SAFETY, ""].join("\n");
}

function spliced(body: string): string {
  const result = spliceSection(body, SECTION);
  if (!("body" in result)) {
    throw new Error(`spliceSection refused: ${result.error}`);
  }
  return result.body;
}

const DECLARATION_START =
  /^(Refs #|Closes #|Reason:|Pattern override:|No flag:|Live run:|Decision:|Safety pattern:)/;

function declarationLinesOf(body: string): string[] {
  return body.split("\n").filter((line) => DECLARATION_START.test(line));
}

const FIVE_LINES = [
  "Pattern override: owner-main said yes",
  "Reason: the ticket names no pattern",
  "No flag: judge-pattern-none",
  "Live run: 9559 on kore-vps",
  "Decision: #9559",
];

describe("spliceSection keeps the Refs and Pattern override lines above the Safety pattern line", () => {
  it("keeps Refs, Pattern override and Safety pattern in this order after a second splice", () => {
    const body = bodyWith([
      "Refs #9559",
      "Pattern override: owner-main said yes",
    ]);
    const again = spliced(spliced(body));

    expect(declarationLinesOf(again)).toEqual([
      "Refs #9559",
      "Pattern override: owner-main said yes",
      SAFETY,
    ]);
    expect(
      again.split("\n").filter((line) => line === "## Evidence"),
    ).toHaveLength(1);
  });

  it("keeps a Reason line above the Safety pattern line after a second splice", () => {
    const body = bodyWith([
      "Refs #9559",
      "Reason: the ticket names no pattern",
    ]);

    expect(declarationLinesOf(spliced(spliced(body)))).toEqual([
      "Refs #9559",
      "Reason: the ticket names no pattern",
      SAFETY,
    ]);
  });

  it.each(FIVE_LINES)(
    "keeps the line %s above the Safety pattern line after a splice",
    (line) => {
      expect(declarationLinesOf(spliced(bodyWith([line])))).toEqual([
        line,
        SAFETY,
      ]);
    },
  );

  it("keeps a Closes line above the Pattern override line and the Safety pattern line", () => {
    const body = bodyWith([
      "Closes #9559",
      "Pattern override: owner-main said yes",
    ]);

    expect(declarationLinesOf(spliced(spliced(body)))).toEqual([
      "Closes #9559",
      "Pattern override: owner-main said yes",
      SAFETY,
    ]);
  });
});

describe("spliceSection keeps declaration lines a writer put below the Evidence section", () => {
  it("keeps a Pattern override line that a writer put below the Evidence section", () => {
    const written = spliced(bodyWith([]));
    const edited = written.replace(
      SAFETY,
      `Pattern override: owner-main said yes\n${SAFETY}`,
    );
    const again = spliced(edited);

    expect(declarationLinesOf(again)).toEqual([
      "Pattern override: owner-main said yes",
      SAFETY,
    ]);
    expect(
      again.split("\n").filter((line) => line === "## Evidence"),
    ).toHaveLength(1);
  });

  it("keeps Refs and Pattern override lines that a writer put below the Evidence section, in order", () => {
    const written = spliced(bodyWith([]));
    const edited = written.replace(
      SAFETY,
      `Refs #9559\nPattern override: owner-main said yes\n${SAFETY}`,
    );

    expect(declarationLinesOf(spliced(edited))).toEqual([
      "Refs #9559",
      "Pattern override: owner-main said yes",
      SAFETY,
    ]);
  });
});

describe("spliceSection refuses a declaration line it cannot keep, and changes nothing", () => {
  it("refuses a Pattern override line written inside the Evidence section, naming the line and the fix", () => {
    const body = [
      "Summary of the change.",
      "",
      "## Evidence",
      "",
      "Head: `0123456789abcdef`",
      "Pattern override: stray",
      "",
      SAFETY,
      "",
    ].join("\n");
    const result = spliceSection(body, SECTION);

    expect(result).not.toHaveProperty("body");
    expect(result).toHaveProperty("error");
    const error = (result as { error: string }).error;
    expect(error).toContain("Pattern override: stray");
    expect(error).toContain("## Evidence");
    expect(error).toContain("Move that line above the");
  });

  it("does not refuse a line that looks like a declaration inside a fenced block of the Evidence section", () => {
    const body = [
      "Summary of the change.",
      "",
      "## Evidence",
      "",
      "```",
      "Decision: quoted output of a run",
      "```",
      "",
      SAFETY,
      "",
    ].join("\n");

    expect(spliceSection(body, SECTION)).toHaveProperty("body");
    expect(spliced(body)).toContain(SAFETY);
  });
});

describe("sectionIn keeps the section digest when a writer adds a declaration line above the Safety pattern line", () => {
  it.each(FIVE_LINES)(
    "reads the same section after the writer adds the line %s",
    (line) => {
      const written = spliced(bodyWith(["Refs #9559"]));
      const edited = written.replace(SAFETY, `${line}\n${SAFETY}`);

      expect(sectionIn(edited)).toBe(sectionIn(written));
      expect(digestOf(sectionIn(edited) ?? "")).toBe(
        digestOf(sectionIn(written) ?? ""),
      );
    },
  );
});

function crlf(body: string): string {
  return body.replace(/\n/g, "\r\n");
}

function withoutCarriageReturns(body: string): string {
  return body.replace(/\r/g, "");
}

describe("spliceSection keeps the declaration lines of a CRLF body", () => {
  it("keeps Refs, Pattern override and Safety pattern in this order after a second splice", () => {
    const body = crlf(
      bodyWith(["Refs #9559", "Pattern override: owner-main said yes"]),
    );

    expect(
      declarationLinesOf(withoutCarriageReturns(spliced(spliced(body)))),
    ).toEqual(["Refs #9559", "Pattern override: owner-main said yes", SAFETY]);
  });
});

describe("sectionIn reads the same digest for a CRLF body as for an LF body", () => {
  it("keeps the digest when a writer adds a Pattern override line above the Safety pattern line", () => {
    const written = spliced(crlf(bodyWith(["Refs #9559"])));
    const edited = written.replace(
      SAFETY,
      `Pattern override: owner-main said yes\r\n${SAFETY}`,
    );

    expect(sectionIn(edited)).toBe(sectionIn(written));
    expect(digestOf(sectionIn(edited) ?? "")).toBe(
      digestOf(sectionIn(written) ?? ""),
    );
  });
});

describe("spliceSection refuses a CRLF body with a stray declaration line after a fenced block", () => {
  it("refuses, and names the stray line, when the fence closes with a carriage return", () => {
    const body = crlf(
      [
        "Summary of the change.",
        "",
        "## Evidence",
        "",
        "```",
        "quoted output",
        "```",
        "",
        "Pattern override: stray",
        "",
        SAFETY,
        "",
      ].join("\n"),
    );
    const result = spliceSection(body, SECTION);

    expect(result).not.toHaveProperty("body");
    expect((result as { error: string }).error).toContain(
      "Pattern override: stray",
    );
  });
});
