import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { evidenceAudit } from "./evidence-audit.js";
import { time } from "./github-waits.js";
import { inWindow } from "./scope.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-waits.js", () => ({ time: vi.fn() }));
vi.mock("./scope.js", () => ({ inWindow: vi.fn() }));

/** The window is [10, 1000) in milliseconds: it starts at 10 and ends before 1000. */
const WINDOW: [number, number] = [10, 1000];
const HEAD = "995ea18e2a34905847131e893208bd705863304b";
const OTHER_HEAD = "26860690f7a0f0f3c5d09449084795287de39f9d";

let ids = 0;

/** An event at `ms`, which the mocked clock reads back from its occurredAt. */
function event(
  ms: number,
  kind: LedgerEvent["kind"],
  fields: Partial<LedgerEvent> = {},
): LedgerEvent {
  ids += 1;
  return {
    schema: 1,
    id: `e${ids}`,
    source: "github",
    kind,
    occurredAt: new Date(ms).toISOString(),
    recordedAt: new Date(ms).toISOString(),
    ...fields,
  };
}

const refuse = (ms: number, number = 2397, head = HEAD) =>
  event(ms, "evidence.would-refuse", {
    number,
    head,
    label: "evidence-missing",
  });
const verdict = (ms: number, label: string, number = 2397, head = "995ea18e") =>
  event(ms, "evidence.verdict", { number, head, label });
const passMissing = (ms: number) =>
  event(ms, "evidence.would-pass-missing", {
    number: 2400,
    head: HEAD,
    label: "evidence-missing",
  });

beforeEach(() => {
  vi.mocked(time).mockImplementation((e) => Date.parse(e.occurredAt));
  vi.mocked(inWindow).mockImplementation(
    (span, at) => at >= span[0] && at < span[1],
  );
});

describe("evidenceAudit: judge-evidence's false refusals and would-pass-missing count (#2406)", () => {
  it("counts a would-refuse the advisor judged FALSE as a false refusal, paired by PR and abbreviated head", () => {
    expect(evidenceAudit([refuse(20), verdict(2000, "false")], WINDOW)).toEqual(
      {
        wouldRefuse: 1,
        falseRefusals: 1,
        realRefusals: 0,
        unjudged: 0,
        wouldPassMissing: 0,
      },
    );
  });

  it("counts a would-refuse judged REAL as real, never as false", () => {
    expect(
      evidenceAudit([refuse(20), verdict(30, "real")], WINDOW),
    ).toMatchObject({ falseRefusals: 0, realRefusals: 1, unjudged: 0 });
  });

  it("counts a would-refuse with no verdict as unjudged, never as false", () => {
    expect(evidenceAudit([refuse(20)], WINDOW)).toMatchObject({
      wouldRefuse: 1,
      falseRefusals: 0,
      realRefusals: 0,
      unjudged: 1,
    });
  });

  it("does not pair a verdict on the same PR at another head", () => {
    expect(
      evidenceAudit(
        [refuse(20, 2397, OTHER_HEAD), verdict(30, "false")],
        WINDOW,
      ),
    ).toMatchObject({ falseRefusals: 0, unjudged: 1 });
  });

  it("does not pair a verdict on another PR at the same head", () => {
    expect(
      evidenceAudit([refuse(20), verdict(30, "false", 2393)], WINDOW),
    ).toMatchObject({ falseRefusals: 0, unjudged: 1 });
  });
});

describe("evidenceAudit: several verdicts and the window", () => {
  it("judges every would-refuse at one PR and head by its verdict, as two reasons on one head share one", () => {
    expect(
      evidenceAudit(
        [refuse(20, 2474), refuse(40, 2474), verdict(50, "real", 2474)],
        WINDOW,
      ),
    ).toMatchObject({ wouldRefuse: 2, realRefusals: 2, unjudged: 0 });
  });

  it("takes the latest verdict when the advisor judged one PR and head twice", () => {
    expect(
      evidenceAudit(
        [refuse(20), verdict(60, "false"), verdict(30, "real")],
        WINDOW,
      ),
    ).toMatchObject({ falseRefusals: 1, realRefusals: 0 });
  });

  it("counts only the would-refuse and would-pass-missing events inside the window", () => {
    expect(
      evidenceAudit(
        [
          refuse(5),
          refuse(20),
          passMissing(5),
          passMissing(500),
          passMissing(1000),
        ],
        WINDOW,
      ),
    ).toMatchObject({ wouldRefuse: 1, wouldPassMissing: 1 });
  });

  it("reads zero for every figure when the window holds no judge-evidence event", () => {
    expect(evidenceAudit([], WINDOW)).toEqual({
      wouldRefuse: 0,
      falseRefusals: 0,
      realRefusals: 0,
      unjudged: 0,
      wouldPassMissing: 0,
    });
  });
});
