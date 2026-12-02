import { describe, expect, it } from "vitest";
import { ORDINARY } from "./guard-corpus.js";
import * as replCorpus from "./guard-corpus-repl.js";

const READ_ONLY = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
];

describe("REPL corpus data", () => {
  it("exports only the report heredocs: no read-only role's REPL or report write is a corpus case (#2676 G1a)", () => {
    expect(Object.keys(replCorpus).sort()).toEqual(["REPORT_ORDINARY"]);
  });

  it("keeps a read-only role's session report heredoc as an ordinary Bash call", () => {
    expect(replCorpus.REPORT_ORDINARY.map((c) => c.role)).toEqual(READ_ONLY);
    for (const c of replCorpus.REPORT_ORDINARY) {
      expect(c.tool).toBe("Bash");
      expect(
        c.input.startsWith("node skills/bin/harness.mjs session report "),
      ).toBe(true);
      expect(c.input.endsWith("\nEOF")).toBe(true);
    }
  });

  it("wires the report heredocs into the ordinary calls", () => {
    expect(ORDINARY).toEqual(
      expect.arrayContaining([...replCorpus.REPORT_ORDINARY]),
    );
  });
});
