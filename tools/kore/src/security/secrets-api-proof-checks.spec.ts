import { describe, expect, test } from "vitest";
import {
  checkProofAnswers,
  failedCheckNames,
  proofCheckNames,
  seededVersion,
} from "./secrets-api-proof.js";
import { answersWith } from "./secrets-api-proof-support.js";

const madeUpValue = "made-up-value-0123456789ab";

function checkNamed(name: string, overrides = {}) {
  return checkProofAnswers(answersWith(overrides), [madeUpValue]).find(
    (item) => item.name === name,
  );
}

describe("the first-value check of the write", () => {
  test("fails when the 409 body names none of the three missing facts", () => {
    const checks = checkProofAnswers(
      answersWith({
        writeGate: {
          status: 409,
          body: JSON.stringify({
            error:
              "The first application value of this environment waits for facts that the record does not show.",
          }),
        },
      }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.writeGateRefuses,
    );
  });

  test("fails when the 409 body names only two of the three missing facts", () => {
    const checks = checkProofAnswers(
      answersWith({
        writeGate: {
          status: 409,
          body: JSON.stringify({
            error:
              "The first application value of this environment waits for facts that the record does not show: `restoreDrillPassed`, `snapshotJobRan`.",
          }),
        },
      }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.writeGateRefuses,
    );
  });
});

describe("the first-value write-gate version check of the proof", () => {
  test("fails when the refused 409 write under a name with no made-up- start changes the entry version", () => {
    const checks = checkProofAnswers(
      answersWith({ writeGateVersionAfter: seededVersion + 1 }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.writeGateKeepsVersion,
    );
  });

  test("fails when the entry has no version after the refused 409 write", () => {
    const checks = checkProofAnswers(
      answersWith({ writeGateVersionAfter: undefined }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.writeGateKeepsVersion,
    );
  });

  test("holds when the refused 409 write under a name with no made-up- start keeps the entry version", () => {
    const check = checkNamed(proofCheckNames.writeGateKeepsVersion);
    expect(check?.holds).toBe(true);
  });
});

describe("the broken-body check of the proof", () => {
  test("fails when the list after the broken body does not answer 200 with the secret", () => {
    const checks = checkProofAnswers(
      answersWith({
        afterBrokenBody: {
          list: { status: 500, body: "{}" },
          restartsBefore: 0,
          restartsAfter: 0,
        },
      }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.brokenBodyKeepsServer,
    );
  });

  test("fails when the server pod restarted after the broken body", () => {
    const checks = checkProofAnswers(
      answersWith({
        afterBrokenBody: {
          list: answersWith().list,
          restartsBefore: 0,
          restartsAfter: 1,
        },
      }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.brokenBodyKeepsServer,
    );
  });

  test("holds when the list still names the secret and no restart was added", () => {
    const check = checkNamed(proofCheckNames.brokenBodyKeepsServer);
    expect(check?.holds).toBe(true);
  });
});

describe("the reserved-service delete check of the proof", () => {
  test("fails when the delete of the reserved service does not answer 400", () => {
    const checks = checkProofAnswers(
      answersWith({ reservedDelete: { status: 200, body: "{}" } }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesReservedDelete,
    );
  });

  test("fails when the entry has no version after the delete", () => {
    const checks = checkProofAnswers(
      answersWith({ reservedVersionAfterDelete: undefined }),
      [madeUpValue],
    );
    expect(failedCheckNames(checks)).toContain(
      proofCheckNames.refusesReservedDelete,
    );
  });

  test("holds when the delete answers 400 and the entry keeps its version", () => {
    const check = checkNamed(proofCheckNames.refusesReservedDelete);
    expect(check?.holds).toBe(true);
  });
});
