import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordedOutcome } from "../outcome/index.js";
import {
  liveProofOf,
  missingPartsOf,
  profileOf,
  type Profile,
} from "./profile.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
} from "./section.js";
import { postEvidenceStatus, stateOf } from "./status.js";
import { writeEvidence, type EvidenceInput } from "./write.js";
import { FakeRunner } from "./write-support.js";
import { runsOf } from "./write-runs.js";

vi.mock("./write-runs.js", () => ({ runsOf: vi.fn() }));
vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  findingsOf: vi.fn(() => []),
  findingMessage: vi.fn(),
}));
vi.mock("./merge-base.js", () => ({
  mergeBaseOf: vi.fn(),
  runAtMergeBase: vi.fn(),
}));
vi.mock("./section.js", () => ({
  digestOf: vi.fn(),
  hasDeclaration: vi.fn(),
  renderSection: vi.fn(),
  runSectionOf: vi.fn(() => ({})),
  spliceSection: vi.fn(),
}));
vi.mock("./status.js", () => ({
  postEvidenceStatus: vi.fn(),
  runStatusOf: vi.fn(() => ({})),
  stateOf: vi.fn(),
}));
vi.mock("./profile.js", () => ({
  briefOf: vi.fn(),
  changeOf: vi.fn(async () => ({ docsOnly: false, structural: false })),
  liveProofOf: vi.fn(),
  missingPartsOf: vi.fn(),
  profileOf: vi.fn(),
}));

const LIVE: Profile = {
  name: "live-proof",
  from: "shape:live-proof",
  diagram: false,
  proof: "live-outcome",
};
const CODE: Profile = {
  name: "code",
  from: "safety pattern no-behaviour-change",
  diagram: true,
  proof: "tests",
};
const OUTCOME: RecordedOutcome = {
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

const PR = 2199;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BODY = "Refs #2199\nIdea: 4\nSafety pattern: no-behaviour-change\n";
const DIGEST = `sha256:${"b".repeat(64)}`;
const MERMAID = "graph TD\n  A --> B\n";

const view = {
  match: (command: string, args: readonly string[]) =>
    command === "gh" && args[1] === "view",
  result: {
    stdout: JSON.stringify({
      headRefOid: HEAD,
      body: BODY,
      baseRefOid: "fedcba9876543210fedcba9876543210fedcba98",
      labels: [{ name: "shape:live-proof" }],
    }),
  },
};

const input = (commands: string[], tests: string[] = []): EvidenceInput => ({
  pr: PR,
  repo: "corekraft/kore",
  root: "/repo",
  commands,
  tests,
  diagram: { path: "diagram.mmd", read: () => Promise.resolve(MERMAID) },
  env: {},
  sign: (body) => ({ body: `sender: the main session (pr evidence)\n${body}` }),
});

const postedEdits = (runner: FakeRunner) =>
  runner.calls.filter(
    (call) => call.command === "gh" && call.args[1] === "edit",
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(digestOf).mockReturnValue(DIGEST);
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue("## Evidence (stubbed section)\n");
  vi.mocked(spliceSection).mockReturnValue({ body: BODY });
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
  vi.mocked(runsOf).mockResolvedValue([
    { command: "npm test", code: 0, output: "" },
  ]);
  vi.mocked(profileOf).mockReturnValue(LIVE);
  vi.mocked(missingPartsOf).mockReturnValue([]);
});

describe("writeEvidence shows a live proof's recorded kore-vps outcome in its Proof part", () => {
  it("passes the outcome liveProofOf counts into the section, and reads it through the outcome port", async () => {
    vi.mocked(liveProofOf).mockResolvedValue({ ok: true, outcome: OUTCOME });
    const recordedOutcome = vi.fn();
    const provenance = vi.fn(() => Promise.resolve(false));
    const runner = new FakeRunner([view]);
    await writeEvidence(runner, {
      ...input(["npm test"]),
      recordedOutcome,
      provenance,
    });
    expect(vi.mocked(liveProofOf).mock.calls[0]?.[1]).toBe(recordedOutcome);
    expect(vi.mocked(liveProofOf).mock.calls[0]?.[2]).toBe(provenance);
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "" }],
      diagram: MERMAID,
      outcome: OUTCOME,
    });
  });

  it("hands the refusal the provenance reader, so the command it names carries --path while proof-provenance is on", async () => {
    const provenance = vi.fn(() => Promise.resolve(true));
    vi.mocked(liveProofOf).mockResolvedValue({
      ok: false,
      reason: "no outcome",
    });
    const runner = new FakeRunner([view]);
    await expect(
      writeEvidence(runner, { ...input(["npm test"]), provenance }),
    ).rejects.toThrow("no outcome");
    expect(vi.mocked(liveProofOf).mock.calls[0]?.[2]).toBe(provenance);
  });

  it("refuses a live proof with no counted outcome before anything runs, with the reason", async () => {
    vi.mocked(liveProofOf).mockResolvedValue({
      ok: false,
      reason: "The live-proof profile needs a recorded kore-vps outcome.",
    });
    const runner = new FakeRunner([view]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      "harness pr evidence refuses to write the Evidence section of PR #2199, so nothing ran or was posted. The live-proof profile needs a recorded kore-vps outcome.",
    );
    expect(vi.mocked(runsOf)).not.toHaveBeenCalled();
    expect(postedEdits(runner)).toEqual([]);
  });

  it("reads no outcome for a profile that needs none", async () => {
    vi.mocked(profileOf).mockReturnValue(CODE);
    await writeEvidence(new FakeRunner([view]), input(["npm test"], ["t"]));
    expect(vi.mocked(liveProofOf)).not.toHaveBeenCalled();
  });
});

describe("writeEvidence states an activation's skipped outcome by the decision's title", () => {
  it("names the live-proof decision by its title, never by an ADR number, in the skipped-outcome line", async () => {
    vi.mocked(profileOf).mockReturnValue({
      name: "activation",
      from: "shape:activation",
      diagram: false,
      proof: "outcome",
    });
    await writeEvidence(new FakeRunner([view]), input(["npm test"]));
    const skip = vi.mocked(renderSection).mock.lastCall?.[0].proofSkip;
    expect(skip).not.toMatch(/ADR \d/);
  });
});
