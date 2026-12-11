import { describe, expect, it } from "vitest";
import { recordedLabels } from "./flag-activation-records.js";
import { fakeLedger } from "./command-support.js";

const FLAG = "ingress-agentgateway";
const LABEL = `${FLAG}@vps`;
const EARLIER = "2026-01-02T03:00:00.000Z";
const LATER = "2026-01-02T04:00:00.000Z";

function activated(label: string, occurredAt: string) {
  return { kind: "flag.activated" as const, label, occurredAt };
}

function pending(label: string, occurredAt: string) {
  return { kind: "flag.activation-pending" as const, label, occurredAt };
}

describe("recordedLabels counts a label as activated only by a flag.activated record", () => {
  it("counts a label with an activation and no pending record", async () => {
    const { ledger } = fakeLedger([activated(LABEL, EARLIER)]);
    expect(await recordedLabels(ledger)).toEqual(new Set([LABEL]));
  });

  it("does not count a label with only a pending record, so a merge-run is not an activation", async () => {
    const { ledger } = fakeLedger([pending(LABEL, EARLIER)]);
    expect(await recordedLabels(ledger)).toEqual(new Set());
  });

  it("counts a label whose activation came after its pending record, once the outcome is recorded", async () => {
    const { ledger } = fakeLedger([
      pending(LABEL, EARLIER),
      activated(LABEL, LATER),
    ]);
    expect(await recordedLabels(ledger)).toEqual(new Set([LABEL]));
  });

  it("does not count a label whose pending record is newer than its last activation, so a merge-run after an earlier activation is recorded again", async () => {
    const { ledger } = fakeLedger([
      activated(LABEL, EARLIER),
      pending(LABEL, LATER),
    ]);
    expect(await recordedLabels(ledger)).toEqual(new Set());
  });

  it("ignores records of other kinds that carry the same label", async () => {
    const { ledger } = fakeLedger([
      { kind: "session.start", label: LABEL, occurredAt: EARLIER },
    ]);
    expect(await recordedLabels(ledger)).toEqual(new Set());
  });
});
