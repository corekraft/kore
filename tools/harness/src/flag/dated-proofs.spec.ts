import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import { datedProofs } from "./dated-proofs.js";
import { fakeRepository, type FakeIdea } from "./flag-support.js";
import {
  countedSource,
  lines,
  lockJudge,
  type Judge,
  type ProofSource,
} from "./proof.js";
import type { ReleaseLock } from "./release-lock.js";

vi.mock("../idea/index.js");
vi.mock("./proof.js");

const RELEASE: ReleaseLock = {
  cilium: { version: "1.0.0", digest: "sha256:aa" },
};
const JUDGE: Judge = () => undefined;

function outcome(fields: Record<string, string> = {}): string {
  return JSON.stringify({
    Result: "confirmed",
    Kind: "verification",
    Source: "live-run",
    Flag: "in-cluster-ca",
    Environment: "local",
    Recorded: "2026-11-03",
    ...fields,
  });
}

const idea = (number: string, body: string | undefined): FakeIdea => ({
  number,
  path: `docs/ideas/${number}-proof.md`,
  text: body ?? "",
});

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) =>
    text === "" ? undefined : text,
  );
  vi.mocked(lines).mockImplementation(
    (section) =>
      new Map(Object.entries(JSON.parse(section) as Record<string, string>)),
  );
  vi.mocked(lockJudge).mockReturnValue(JUDGE);
  vi.mocked(countedSource).mockImplementation(
    (_path, fields) => fields.get("Source") as ProofSource,
  );
});

describe("datedProofs reads every counted outcome, dated by its recorded day", () => {
  it("keeps each counted outcome with its flag, environment, source and the recorded day at UTC midnight", async () => {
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
    expect(await datedProofs(repo, undefined, () => false)).toEqual([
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
    const found = await datedProofs(repo, undefined, () => false);
    expect(found.map((p) => p.idea)).toEqual(["0001", "0002"]);
  });

  it("keeps the source the counting rule returns, not the one recorded", async () => {
    vi.mocked(countedSource).mockReturnValue("owner-waiver");
    const repo = fakeRepository([idea("0001", outcome())]);
    const found = await datedProofs(repo, undefined, () => false);
    expect(found.map((p) => p.source)).toEqual(["owner-waiver"]);
  });
});

describe("datedProofs leaves to the counting rule which outcomes count", () => {
  it("passes the release lock's judge and each environment's production mark to the counting rule", async () => {
    const repo = fakeRepository([
      idea("0001", outcome({ Environment: "vps" })),
      idea("0002", outcome({ Environment: "local" })),
    ]);
    const production = vi.fn((environment: string) => environment === "vps");
    await datedProofs(repo, RELEASE, production);
    expect(lockJudge).toHaveBeenCalledWith(RELEASE);
    expect(countedSource).toHaveBeenCalledWith(
      "docs/ideas/0001-proof.md",
      expect.any(Map),
      JUDGE,
      true,
    );
    expect(countedSource).toHaveBeenCalledWith(
      "docs/ideas/0002-proof.md",
      expect.any(Map),
      JUDGE,
      false,
    );
  });

  it("leaves out an outcome the counting rule does not count, and keeps the rest", async () => {
    vi.mocked(countedSource).mockImplementation((path, fields) =>
      path === "docs/ideas/0002-proof.md"
        ? undefined
        : (fields.get("Source") as ProofSource),
    );
    const repo = fakeRepository([
      idea("0001", outcome()),
      idea("0002", outcome()),
    ]);
    const found = await datedProofs(repo, undefined, () => false);
    expect(found.map((p) => p.idea)).toEqual(["0001"]);
  });

  it("leaves out, without asking the counting rule, an outcome with no flag, environment, dated day or confirmed verification, and an idea with no outcome", async () => {
    const repo = fakeRepository([
      idea("0001", outcome({ Flag: "" })),
      idea("0002", outcome({ Environment: "" })),
      idea("0003", outcome({ Recorded: "last week" })),
      idea("0004", outcome({ Result: "refuted" })),
      idea("0005", outcome({ Kind: "research" })),
      idea("0006", undefined),
    ]);
    expect(await datedProofs(repo, RELEASE, () => false)).toEqual([]);
    expect(countedSource).not.toHaveBeenCalled();
  });
});
