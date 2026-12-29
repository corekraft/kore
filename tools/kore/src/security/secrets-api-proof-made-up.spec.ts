import { describe, expect, test } from "vitest";
import {
  checkProofAnswers,
  failedCheckNames,
  proofCheckNames,
  proofNames,
  proofService,
  proofSuborg,
  serverValues,
} from "./secrets-api-proof.js";
import {
  countAuditReads,
  madeUpChartLine,
  openBaoKvPath,
  proofMadeUpName,
  proofMadeUpOtherName,
  proofReaderName,
  readerLine,
} from "./secrets-api-proof-made-up.js";
import { answersWith } from "./secrets-api-proof-support.js";

const runId = "0123456789ab";
const madeUpValue = "made-up-value-0123456789ab";
const otherValue = "made-up-second-value-0123456789ab";
const madeUpPath = openBaoKvPath(
  proofSuborg,
  `${proofService}/${proofMadeUpName}`,
);
const otherPath = openBaoKvPath(
  proofSuborg,
  `${proofService}/${proofMadeUpOtherName}`,
);
const values = [madeUpValue, otherValue];

function auditLine(reader: string, operation: string, path: string): string {
  return JSON.stringify({
    type: "response",
    request: { operation, path },
    auth: { display_name: `token-${reader}` },
  });
}

describe("the made-up chart value and the reader line of the proof", () => {
  test("serverValues turns the made-up chart value on, in the local environment", () => {
    expect(serverValues(proofNames(runId))).toMatchObject({
      madeUpValues: "on",
      environment: "local",
    });
  });

  test("the chart value line says that the value is a chart value, not an activation", () => {
    const line = madeUpChartLine();
    expect(line).toContain("chart value");
    expect(line).toContain("not an activation");
  });

  test("the reader line shows the status, the path and equal: yes, and no value", () => {
    const line = readerLine(madeUpPath, 200, true);
    expect(line).toContain("200");
    expect(line).toContain(madeUpPath);
    expect(line).toContain("equal: yes");
    expect(line).not.toContain(madeUpValue);
  });

  test("the reader line shows equal: no when the value the reader read is not the one written", () => {
    expect(readerLine(madeUpPath, 200, false)).toContain("equal: no");
  });
});

describe("the audit count of the proof", () => {
  test("counts the one read line of the reader on the path", () => {
    const text = [
      auditLine(proofReaderName, "read", madeUpPath),
      auditLine("made-up-no-right", "read", madeUpPath),
    ].join("\n");
    expect(countAuditReads(text, proofReaderName, madeUpPath)).toBe(1);
  });

  test("does not count a read of the reader on another path", () => {
    const text = auditLine(proofReaderName, "read", otherPath);
    expect(countAuditReads(text, proofReaderName, madeUpPath)).toBe(0);
  });
});

describe("the made-up checks of the proof, on the write and the reader", () => {
  test("fails the writer check when the made-up write is refused", () => {
    const checks = checkProofAnswers(
      answersWith({ writerWrites: { status: 409, body: "{}" } }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.writerWritesMadeUp,
    );
  });

  test("fails the refusal check when a plain value under a made-up name is not answered 400", () => {
    const checks = checkProofAnswers(
      answersWith({ badValueWrite: { status: 200, body: "{}" } }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesPlainValueUnderMadeUpName,
    );
  });

  test("fails the reader check when the value the reader reads is not the one written", () => {
    const checks = checkProofAnswers(
      answersWith({ readerRead: { status: 200, equal: false } }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.readerReadsValue,
    );
  });

  test("fails the second-write check when the reader still reads the first value", () => {
    const checks = checkProofAnswers(
      answersWith({ readerReadAfterSecond: { status: 200, equal: false } }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.secondWriteChangesValue,
    );
  });
});

describe("the version check of the refused plain-value write", () => {
  test("fails when the refused 400 write of a plain value under a made-up- name changes the entry version", () => {
    const checks = checkProofAnswers(
      answersWith({ badValueVersionAfter: 2 }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesPlainValueKeepsVersion,
    );
  });

  test("fails when the entry has no version after the refused 400 write", () => {
    const checks = checkProofAnswers(
      answersWith({ badValueVersionAfter: undefined }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesPlainValueKeepsVersion,
    );
  });

  test("holds when the refused 400 write of a plain value under a made-up- name keeps the entry version", () => {
    const check = checkProofAnswers(answersWith(), values).find(
      (item) => item.name === proofCheckNames.refusesPlainValueKeepsVersion,
    );
    expect(check?.holds).toBe(true);
  });
});

describe("the refused calls of the proof, on the reader and the audit", () => {
  test("fails the no-right check when the second reader is not refused with 403", () => {
    const checks = checkProofAnswers(
      answersWith({ noRightRead: { status: 200, body: "{}" } }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesReaderWithNoRight,
    );
  });

  test("fails the other-path check when the first reader is not refused with 403 on another path", () => {
    const checks = checkProofAnswers(
      answersWith({ otherPathRead: { status: 200, body: "{}" } }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesReaderOtherPath,
    );
  });

  test("fails the audit check when the audit file holds no read line of the reader on the path", () => {
    const checks = checkProofAnswers(
      answersWith({ auditFile: auditLine(proofReaderName, "read", otherPath) }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.auditHoldsTwoReadLines,
    );
  });

  test("fails the audit check when the audit file holds one read line of the reader on the path", () => {
    const auditFile = `${auditLine(proofReaderName, "read", madeUpPath)}\n`;
    const checks = checkProofAnswers(answersWith({ auditFile }), values);
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.auditHoldsTwoReadLines,
    );
  });

  test("fails the audit check when the audit file holds three read lines of the reader on the path", () => {
    const line = `${auditLine(proofReaderName, "read", madeUpPath)}\n`;
    const checks = checkProofAnswers(
      answersWith({ auditFile: line.repeat(3) }),
      values,
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.auditHoldsTwoReadLines,
    );
  });

  test("passes the audit check when the audit file holds two read lines of the reader on the path", () => {
    const line = `${auditLine(proofReaderName, "read", madeUpPath)}\n`;
    const checks = checkProofAnswers(
      answersWith({ auditFile: line.repeat(2) }),
      values,
    );
    expect(failedCheckNames(checks)).not.toContain(
      proofCheckNames.auditHoldsTwoReadLines,
    );
  });

  test("fails the audit check when the audit file holds a made-up value in clear text, and the detail names no value", () => {
    const line = `${auditLine(proofReaderName, "read", madeUpPath)}\n`;
    const auditFile = `${line.repeat(2)}${madeUpValue}\n`;
    const checks = checkProofAnswers(answersWith({ auditFile }), values);
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.auditHoldsTwoReadLines,
    );
    expect(JSON.stringify(checks)).not.toContain(madeUpValue);
  });
});
