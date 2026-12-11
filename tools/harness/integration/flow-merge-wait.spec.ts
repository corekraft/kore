import { describe, expect, it } from "vitest";
import { buildReport } from "../src/flow/index.js";
import type { Kind, LedgerEvent } from "../src/ledger/index.js";

const AS_OF = new Date("2026-12-09T04:33:00Z");

let seq = 0;

function github(
  kind: Kind,
  occurredAt: string,
  number: number,
  idea?: string,
): LedgerEvent {
  seq += 1;
  return {
    schema: 1,
    id: `github:${kind}:${number}:${seq}`,
    source: "github",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    number,
    ...(idea === undefined ? {} : { idea }),
  };
}

const sample: LedgerEvent[] = [
  github("pr.opened", "2026-12-07T01:27:01Z", 3638, "#3605"),
  github("pr.merged", "2026-12-07T04:13:59Z", 3638, "#3605"),

  github("pr.opened", "2026-12-07T03:06:54Z", 3649, "#3479"),
  github("pr.opened", "2026-12-07T03:46:14Z", 3653, "#3479"),
  github("pr.merged", "2026-12-07T06:02:44Z", 3653),

  github("pr.opened", "2026-12-07T04:49:27Z", 3657, "#3651"),
  github("pr.merged", "2026-12-07T12:17:46Z", 3657),

  github("pr.opened", "2026-12-08T19:16:17Z", 3964, "#3960"),
  github("pr.opened", "2026-12-08T19:26:22Z", 3969, "#3960"),
  github("pr.merged", "2026-12-09T02:23:47Z", 3969, "#3960"),
];

const SAMPLE_WAIT_SECONDS = 10_018 + 10_550 + 26_899 + 25_650;

function mergeStage() {
  const report = buildReport(sample, {
    asOf: AS_OF,
    minCompletedIdeas: 1,
    since: new Date("2026-12-07T00:00:00Z"),
    until: new Date("2026-12-10T00:00:00Z"),
  });
  const found = report.stages.find((s) => s.stage === "merge");
  if (found === undefined) {
    throw new Error("no merge stage");
  }
  return found;
}

describe("flow report merge wait on a ledger sample", () => {
  it("closes each merge span at its pull request's merge, even when the merge event names no idea", () => {
    expect(mergeStage().waitingSeconds).toBe(SAMPLE_WAIT_SECONDS);
  });

  it("counts the merge of a pull request whose merge event names no idea in its idea's merge events", () => {
    expect(mergeStage().events).toBe(sample.length);
  });

  it("opens the verify stage at the merge of a pull request whose merge event names no idea", () => {
    const verifier: LedgerEvent = {
      schema: 1,
      id: "verifier-1",
      source: "claude",
      kind: "tool.start",
      occurredAt: "2026-12-07T13:00:00Z",
      recordedAt: "2026-12-07T13:00:00Z",
      agent: "issue-3651-verifier",
      idea: "#3651",
    };
    const report = buildReport([...sample, verifier], {
      asOf: AS_OF,
      minCompletedIdeas: 1,
    });
    const verify = report.stages.find((s) => s.stage === "verify");
    expect(verify?.events).toBe(1);
  });
});
