import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDeclaration, type Pattern } from "../judge/index.js";
import type { RecordedOutcome } from "../outcome/index.js";
import { liveProofOf } from "./profile.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  parseDeclaration: vi.fn(),
}));

type Declaration = ReturnType<typeof parseDeclaration>;
const PATTERN: Pattern = "no-behaviour-change";
const declared = (idea: string | undefined): Declaration => ({
  ok: true,
  pattern: PATTERN,
  idea,
  expandStep: undefined,
});

const BODY = "Refs #2199\nIdea: 4\nSafety pattern: no-behaviour-change\n";

const LIVE: RecordedOutcome = {
  idea: "0004",
  path: "docs/ideas/0004-roll-back-in-order.md",
  result: "confirmed",
  kind: "verification",
  source: "live-run",
  flag: "gateway-rollback-order",
  environment: "kore-vps",
  evidence: "https://github.com/corekraft/kore/issues/2199#issuecomment-1",
  recorded: "2026-11-29",
  summary: "Live phase 4 rollback converged on kore-vps.",
};

const outcomeOf = (outcome: RecordedOutcome | undefined) =>
  vi.fn((_idea: string) => Promise.resolve(outcome));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseDeclaration).mockReturnValue(declared("4"));
});

describe("liveProofOf counts a recorded outcome only when it is a kore-vps live run that confirmed its flag", () => {
  it("passes the outcome the Idea line names, read through the outcome port", async () => {
    const read = outcomeOf(LIVE);
    expect(await liveProofOf(BODY, read)).toEqual({ ok: true, outcome: LIVE });
    expect(read).toHaveBeenCalledWith("4");
  });
});

describe("liveProofOf refuses what does not prove the live proof, naming how to record one", () => {
  it("refuses, naming the Idea line, when the PR names no idea, and reads nothing", async () => {
    vi.mocked(parseDeclaration).mockReturnValue(declared(undefined));
    const read = outcomeOf(LIVE);
    const found = await liveProofOf(BODY, read);
    expect(found.ok).toBe(false);
    expect(found).toMatchObject({
      reason: expect.stringContaining("--idea <number or slug>"),
    });
    expect(found).toMatchObject({
      reason: expect.stringContaining("add an Idea: <number or slug> line"),
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("refuses with the harness outcome record command when the idea has no recorded outcome", async () => {
    const found = await liveProofOf(BODY, outcomeOf(undefined));
    expect(found).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        "harness outcome record --idea 4 --kind verification --source live-run --result confirmed --flag <name> --environment kore-vps",
      ),
    });
  });

  it("refuses a local outcome, which does not prove a live proof", async () => {
    const local = { ...LIVE, environment: "local" };
    const found = await liveProofOf(BODY, outcomeOf(local));
    expect(found).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        "it is recorded in local, not kore-vps, and a local outcome does not prove a live proof",
      ),
    });
  });

  it("refuses an owner waiver, which is not a live run", async () => {
    const waived = { ...LIVE, source: "owner-waiver" } as const;
    const found = await liveProofOf(BODY, outcomeOf(waived));
    expect(found).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        "its source is owner-waiver, not a live run",
      ),
    });
  });

  it("refuses a result that did not confirm the flag", async () => {
    const refuted = { ...LIVE, result: "refuted" } as const;
    const found = await liveProofOf(BODY, outcomeOf(refuted));
    expect(found).toMatchObject({
      ok: false,
      reason: expect.stringContaining("its result is refuted, not confirmed"),
    });
  });

  it("refuses an outcome that is not a verification", async () => {
    const usage = { ...LIVE, kind: "usage" } as const;
    const found = await liveProofOf(BODY, outcomeOf(usage));
    expect(found).toMatchObject({
      ok: false,
      reason: expect.stringContaining("its kind is usage, not verification"),
    });
  });
});

describe("liveProofOf names --path in the command it refuses with, while proof-provenance is on", () => {
  it("names --path with the flagged path in the command while proof-provenance is on", async () => {
    const found = await liveProofOf(BODY, outcomeOf(undefined), () =>
      Promise.resolve(true),
    );
    expect(found).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        "--summary <one line> --path <flagged path>, then rerun harness pr evidence.",
      ),
    });
  });

  it("leaves --path out of the command while proof-provenance is off", async () => {
    const found = await liveProofOf(BODY, outcomeOf(undefined), () =>
      Promise.resolve(false),
    );
    expect(found).toMatchObject({
      ok: false,
      reason: expect.not.stringContaining("--path"),
    });
  });
});

describe("liveProofOf reads nothing it cannot read", () => {
  it("refuses with the declaration's own reason, and reads nothing, when the declaration cannot be read", async () => {
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    const read = outcomeOf(LIVE);
    expect(await liveProofOf(BODY, read)).toEqual({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("refuses a live proof with no outcome port, since nothing can be read", async () => {
    const found = await liveProofOf(BODY, undefined);
    expect(found.ok).toBe(false);
  });
});
