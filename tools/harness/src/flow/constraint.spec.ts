import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { constraintOf } from "./constraint.js";
import type { ProofStart } from "./proof-activation.js";

const HOUR = 3_600_000;
const T0 = Date.parse("2026-11-01T00:00:00Z");
const ASOF = new Date(T0 + 10 * HOUR);

/** An issue event at a time in milliseconds, optionally carrying a label. */
function issue(
  ms: number,
  kind: LedgerEvent["kind"],
  label?: string,
  number = 7,
): LedgerEvent {
  const occurredAt = new Date(ms).toISOString();
  return {
    schema: 1,
    id: `${kind}:${number}:${label ?? ""}:${ms}`,
    source: "github",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    number,
    ...(label === undefined ? {} : { label }),
  } as LedgerEvent;
}

/** A session launch for an idea, at a time in milliseconds. */
function launch(ms: number, idea: string): LedgerEvent {
  const occurredAt = new Date(ms).toISOString();
  return {
    schema: 1,
    id: `launch:${idea}:${ms}`,
    source: "claude",
    kind: "session.launch",
    occurredAt,
    recordedAt: occurredAt,
    idea,
  } as LedgerEvent;
}

/** A flag activation for a label `<flag>@<environment>`, at a time in milliseconds. */
function activated(ms: number, label: string): LedgerEvent {
  const occurredAt = new Date(ms).toISOString();
  return {
    schema: 1,
    id: `activated:${label}:${ms}`,
    source: "claude",
    kind: "flag.activated",
    occurredAt,
    recordedAt: occurredAt,
    idea: "12",
    label,
  } as LedgerEvent;
}

/** A proof recorded for a flag in an environment, at a time in milliseconds. */
function proof(ms: number, flag: string, environment: string): ProofStart {
  return { idea: "12", flag, environment, at: new Date(ms) };
}

describe("constraintOf: the three waits (#2166)", () => {
  it("names the owner decision wait when it is the largest of the three", () => {
    const constraint = constraintOf({
      events: [
        issue(T0, "issue.labelled", "needs-info"),
        issue(T0 + 5 * HOUR, "issue.unlabelled", "needs-info"),
        issue(T0 + HOUR, "issue.ready", undefined, 8),
        launch(T0 + 2 * HOUR, "8"),
        activated(T0 + 2 * HOUR, "flag@local"),
      ],
      proofs: [proof(T0 + HOUR, "flag", "local")],
      asOf: ASOF,
      since: new Date(T0),
    });
    expect(constraint.largest?.wait).toBe("owner-decision");
    expect(constraint.largest?.totalSeconds).toBe(5 * 3600);
    expect(constraint.rows.map((row) => row.totalSeconds)).toEqual([
      5 * 3600,
      3600,
      3600,
    ]);
  });

  it("keeps each wait's resolved spans apart from its open spans", () => {
    const constraint = constraintOf({
      events: [
        issue(T0, "issue.labelled", "needs-info"),
        issue(T0 + HOUR, "issue.labelled", "needs-info", 9),
        issue(T0 + 2 * HOUR, "issue.unlabelled", "needs-info", 9),
      ],
      proofs: [],
      asOf: new Date(T0 + 3 * HOUR),
      since: new Date(T0),
    });
    const [owner] = constraint.rows;
    expect(owner?.wait).toBe("owner-decision");
    expect(owner?.resolved).toEqual([[T0 + HOUR, T0 + 2 * HOUR]]);
    expect(owner?.open).toEqual([[T0, T0 + 3 * HOUR]]);
    expect(owner?.resolvedSeconds).toBe(3600);
    expect(owner?.openSeconds).toBe(3 * 3600);
    expect(owner?.totalSeconds).toBe(4 * 3600);
  });
});

describe("constraintOf: open spans and the window (#2166)", () => {
  it("runs an open slot wait to as-of, and no further", () => {
    const constraint = constraintOf({
      events: [issue(T0, "issue.ready", undefined, 8)],
      proofs: [],
      asOf: new Date(T0 + 4 * HOUR),
      since: new Date(T0),
    });
    const slot = constraint.rows.find((row) => row.wait === "slot");
    expect(slot?.resolved).toEqual([]);
    expect(slot?.open).toEqual([[T0, T0 + 4 * HOUR]]);
  });

  it("clips every wait to the --since and --until window and ignores what falls after --until", () => {
    const constraint = constraintOf({
      events: [
        issue(T0, "issue.labelled", "needs-info"),
        issue(T0 + 3 * HOUR, "issue.unlabelled", "needs-info"),
        issue(T0, "issue.ready", undefined, 8),
        launch(T0 + 3 * HOUR, "8"),
      ],
      proofs: [],
      asOf: ASOF,
      since: new Date(T0 + HOUR),
      until: new Date(T0 + 2 * HOUR),
    });
    expect(constraint.window).toEqual([T0 + HOUR, T0 + 2 * HOUR]);
    const [owner, slot] = constraint.rows;
    expect(owner?.resolved).toEqual([]);
    expect(owner?.open).toEqual([[T0 + HOUR, T0 + 2 * HOUR]]);
    expect(slot?.resolved).toEqual([]);
    expect(slot?.open).toEqual([[T0 + HOUR, T0 + 2 * HOUR]]);
  });
});

describe("constraintOf: proof waits, the largest and the window (#2166)", () => {
  it("reports each environment's proof wait apart, so local and kore-vps are never summed", () => {
    const constraint = constraintOf({
      events: [activated(T0 + 2 * HOUR, "flag@local")],
      proofs: [
        proof(T0, "flag", "local"),
        proof(T0 + HOUR, "flag", "kore-vps"),
      ],
      asOf: ASOF,
      since: new Date(T0),
    });
    const proofRows = constraint.rows.filter(
      (row) => row.wait === "proof-activation",
    );
    expect(proofRows.map((row) => row.environment)).toEqual([
      "kore-vps",
      "local",
    ]);
    expect(proofRows.map((row) => row.totalSeconds)).toEqual([
      9 * 3600,
      2 * 3600,
    ]);
    expect(constraint.largest?.environment).toBe("kore-vps");
  });

  it("names no largest wait when nothing waited in the range", () => {
    const constraint = constraintOf({
      events: [],
      proofs: [],
      asOf: ASOF,
    });
    expect(constraint.largest).toBeNull();
    expect(constraint.rows.map((row) => row.totalSeconds)).toEqual([0, 0]);
    expect(constraint.window).toEqual([ASOF.getTime(), ASOF.getTime()]);
  });

  it("starts the window at the earliest recorded time when --since is absent", () => {
    const constraint = constraintOf({
      events: [issue(T0 + HOUR, "issue.ready", undefined, 8)],
      proofs: [proof(T0, "flag", "local")],
      asOf: ASOF,
    });
    expect(constraint.window).toEqual([T0, ASOF.getTime()]);
  });

  it("keeps the earlier row when two waits tie", () => {
    const constraint = constraintOf({
      events: [
        issue(T0, "issue.labelled", "needs-info"),
        issue(T0 + HOUR, "issue.unlabelled", "needs-info"),
        issue(T0, "issue.ready", undefined, 8),
        launch(T0 + HOUR, "8"),
      ],
      proofs: [],
      asOf: ASOF,
      since: new Date(T0),
    });
    expect(constraint.largest?.wait).toBe("owner-decision");
  });
});
