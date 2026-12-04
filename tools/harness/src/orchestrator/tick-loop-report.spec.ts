import { describe, expect, it } from "vitest";
import { parseProofReport } from "./tick-loop-report.js";

const COMMIT = "a".repeat(40);
const GOOD = [
  "result: confirmed",
  "idea: 0054",
  `commit: ${COMMIT}`,
  "evidence: ledger run 7",
  "summary: the flag served traffic",
].join("\n");

describe("parseProofReport", () => {
  it("reads a proven result and its flagged path", () => {
    expect(parseProofReport(`${GOOD}\npath: kore local up`)).toEqual({
      result: "confirmed",
      idea: "0054",
      commit: COMMIT,
      evidence: "ledger run 7",
      summary: "the flag served traffic",
      path: "kore local up",
    });
  });

  it.each([
    ["no report", undefined, "the proof pane ended without a report"],
    ["a blank report", " \n", "the proof pane ended without a report"],
  ])("fails %s with a cause", (_name, text, cause) => {
    expect(parseProofReport(text)).toEqual({ result: "failed", cause });
  });

  it.each([
    "result: failed\ncause: kore local up waited on the gateway",
    GOOD.replace("confirmed", "maybe"),
    GOOD.replace("idea: 0054", "idea: --closes"),
    GOOD.replace(COMMIT, "main"),
    GOOD.replace("evidence: ledger run 7", ""),
    GOOD.replace("summary: the flag served traffic", ""),
  ])("never reads an outcome from %j", (text) => {
    expect(parseProofReport(text)).toEqual({
      result: "failed",
      cause: text.trim(),
    });
  });
});
