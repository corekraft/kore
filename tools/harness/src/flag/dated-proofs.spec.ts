// Docs: docs/decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md
import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import { fakeRepository, type FakeIdea } from "./flag-support.js";
import { datedProofs } from "./proof.js";
import { readProofLock, type ProofLock } from "./recorded-lock.js";
import { chartDifferences, type ReleaseLock } from "./release-lock.js";

vi.mock("../idea/index.js");
vi.mock("./recorded-lock.js");
vi.mock("./release-lock.js");

const RELEASE: ReleaseLock = {
  cilium: { version: "1.0.0", digest: "sha256:aa" },
};

/** The lock each fake outcome states, keyed by the `Lock` field the spec writes. */
const locks: Record<string, ProofLock> = {
  main: {
    kind: "main",
    charts: [{ name: "cilium", version: "1.0.0", digest: "sha256:aa" }],
  },
  differing: {
    kind: "main",
    charts: [{ name: "cilium", version: "9.9.9", digest: "sha256:bb" }],
  },
  bad: { kind: "invalid", reason: "its lock record is partial" },
  none: { kind: "none" },
};

/** A confirmed verification outcome, as the tool writes it, with the given fields over the defaults. */
function outcome(fields: Record<string, string> = {}): string {
  const all: Record<string, string> = {
    Result: "confirmed",
    Kind: "verification",
    Source: "live-run",
    Flag: "in-cluster-ca",
    Environment: "local",
    Lock: "none",
    Recorded: "2026-11-03",
    ...fields,
  };
  return [
    "## Outcome",
    "",
    ...Object.entries(all).map(([key, value]) => `- ${key}: ${value}`),
  ].join("\n");
}

const idea = (number: string, body: string | undefined): FakeIdea => ({
  number,
  path: `docs/ideas/${number}-proof.md`,
  text: body ?? "",
});

const notProduction = () => false;

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) =>
    text === "" ? undefined : text,
  );
  vi.mocked(readProofLock).mockImplementation(
    (fields) => locks[fields.get("Lock") ?? "none"] ?? { kind: "none" },
  );
  vi.mocked(chartDifferences).mockImplementation((charts) =>
    charts.some((c) => c.version === "9.9.9") ? ["cilium"] : [],
  );
});

describe("datedProofs reads every proof activation would count, dated by its recorded day (#2166)", () => {
  it("keeps each counting outcome with its flag, environment, source and the recorded day at UTC midnight", async () => {
    const repo = fakeRepository([
      idea("0001", outcome()),
      idea(
        "0002",
        outcome({
          Source: "owner-waiver",
          Environment: "kore-vps",
          Recorded: "2026-11-05",
        }),
      ),
    ]);
    expect(await datedProofs(repo, undefined, notProduction)).toEqual([
      {
        idea: "0001",
        path: "docs/ideas/0001-proof.md",
        source: "live-run",
        flag: "in-cluster-ca",
        environment: "local",
        at: new Date("2026-11-03T00:00:00Z"),
      },
      {
        idea: "0002",
        path: "docs/ideas/0002-proof.md",
        source: "owner-waiver",
        flag: "in-cluster-ca",
        environment: "kore-vps",
        at: new Date("2026-11-05T00:00:00Z"),
      },
    ]);
  });

  it("keeps a second proof of the same flag and environment, since each may start a wait", async () => {
    const repo = fakeRepository([
      idea("0001", outcome()),
      idea("0002", outcome({ Recorded: "2026-11-09" })),
    ]);
    const found = await datedProofs(repo, undefined, notProduction);
    expect(found.map((p) => p.idea)).toEqual(["0001", "0002"]);
  });
});

describe("datedProofs applies activation's own rule (#2166)", () => {
  it("counts a main-lock live run only when a release lock is given and its charts equal it", async () => {
    const repo = fakeRepository([
      idea("0001", outcome({ Lock: "main" })),
      idea("0002", outcome({ Lock: "differing" })),
    ]);
    expect(await datedProofs(repo, undefined, notProduction)).toEqual([]);
    const counted = await datedProofs(repo, RELEASE, notProduction);
    expect(counted.map((p) => p.idea)).toEqual(["0001"]);
  });

  it("leaves out a live run whose lock record is invalid", async () => {
    const repo = fakeRepository([idea("0001", outcome({ Lock: "bad" }))]);
    expect(await datedProofs(repo, RELEASE, notProduction)).toEqual([]);
  });

  it("leaves out an owner waiver in a production environment and keeps it elsewhere (ADR 0147)", async () => {
    const repo = fakeRepository([
      idea("0001", outcome({ Source: "owner-waiver", Environment: "vps" })),
      idea("0002", outcome({ Source: "owner-waiver", Environment: "local" })),
    ]);
    const production = vi.fn((environment: string) => environment === "vps");
    const found = await datedProofs(repo, undefined, production);
    expect(found.map((p) => p.idea)).toEqual(["0002"]);
    expect(production).toHaveBeenCalledWith("vps");
  });

  it("leaves out an unknown source, a refuted result, another kind, a missing flag or environment, an undated outcome and an idea with no outcome", async () => {
    const repo = fakeRepository([
      idea("0001", outcome({ Source: "hearsay" })),
      idea("0002", outcome({ Result: "refuted" })),
      idea("0003", outcome({ Kind: "research" })),
      idea("0004", outcome({ Flag: "" })),
      idea("0005", outcome({ Environment: "" })),
      idea("0006", outcome({ Recorded: "last week" })),
      idea("0007", undefined),
    ]);
    expect(await datedProofs(repo, RELEASE, notProduction)).toEqual([]);
  });
});
