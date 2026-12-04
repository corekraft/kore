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

  it("keeps a failed run's report as its cause", () => {
    const text = "result: failed\ncause: kore local up waited on the gateway";

    expect(parseProofReport(`${text}\n`)).toEqual({
      result: "failed",
      cause: text,
    });
  });

  const RESULT = "result: expected confirmed, refuted or failed";
  const IDEA = "idea: expected the idea's number, 1 to 6 digits";
  const SHA =
    "commit: expected the full 40-character lowercase hex SHA of the proven head";
  const EVIDENCE = "evidence: expected the run's log or ledger reference";
  const SUMMARY = "summary: expected one line saying what was observed";

  it.each([
    [GOOD.replace("confirmed", "maybe"), [`rejected ${RESULT}`]],
    [GOOD.replace("result: confirmed", ""), [`missing ${RESULT}`]],
    [GOOD.replace("idea: 0054", "idea: --closes"), [`rejected ${IDEA}`]],
    [GOOD.replace("idea: 0054", ""), [`missing ${IDEA}`]],
    [GOOD.replace(COMMIT, "abc1234"), [`rejected ${SHA}`]],
    [GOOD.replace(`commit: ${COMMIT}`, ""), [`missing ${SHA}`]],
    [GOOD.replace("evidence: ledger run 7", ""), [`missing ${EVIDENCE}`]],
    [
      GOOD.replace("summary: the flag served traffic", ""),
      [`missing ${SUMMARY}`],
    ],
    [
      GOOD.replace(COMMIT, "main").replace("evidence: ledger run 7", ""),
      [`rejected ${SHA}`, `missing ${EVIDENCE}`],
    ],
  ])(
    "never reads an outcome from %j and names each bad field",
    (text, faults) => {
      expect(parseProofReport(text)).toEqual({
        result: "failed",
        cause: [
          "the proof report is malformed:",
          ...faults.map((fault) => `- ${fault}`),
          "",
          "Report:",
          text.trim(),
        ].join("\n"),
      });
    },
  );
});
