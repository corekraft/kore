// writeEvidence for a docs-only change (ADR 0195, #2405): the change is read from the PR's changed
// paths, the docs profile's stated Proof skip is written, and each --run reaches the profile. Every
// collaborator with behaviour is mocked; gh is a fake runner.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommands } from "./checkout.js";
import {
  changeOf,
  missingPartsOf,
  profileOf,
  type Profile,
} from "./profile.js";
import { FakeRunner, type FakeResponse } from "./write-support.js";
import { NO_PROOF_SKIP, renderSection } from "./section.js";
import { writeEvidence, type EvidenceInput } from "./write.js";

vi.mock("./checkout.js", () => ({
  addCheckout: vi.fn(),
  checkoutDir: vi.fn(() => "/repo/.kore/evidence/pr-2192-head"),
  removeCheckout: vi.fn(),
  runCommands: vi.fn(),
}));
vi.mock("./merge-base.js", () => ({
  mergeBaseOf: vi.fn(),
  runAtMergeBase: vi.fn(),
}));
vi.mock("./profile.js", () => ({
  briefOf: vi.fn(),
  changeOf: vi.fn(),
  missingPartsOf: vi.fn(() => []),
  profileOf: vi.fn(),
}));
vi.mock("./section.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./section.js")>()),
  digestOf: vi.fn(() => "sha256:digest"),
  hasDeclaration: vi.fn(() => true),
  renderSection: vi.fn(() => "## Evidence\n"),
  spliceSection: vi.fn((body: string) => ({ body })),
}));
vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  findingsOf: vi.fn(() => []),
  findingMessage: vi.fn(),
}));
vi.mock("./status.js", () => ({
  postEvidenceStatus: vi.fn(),
  stateOf: vi.fn(() => "success"),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BODY = "Summary of the docs.\n\nSafety pattern: no-behaviour-change\n";
const DOCS: Profile = {
  name: "docs",
  from: "docs-only paths",
  diagram: false,
  proof: "none",
};
const KB = "node skills/bin/harness.mjs hook kb-check --strict";

const view = (paths: string[]): FakeResponse => ({
  match: (command, args) => command === "gh" && args[1] === "view",
  result: {
    stdout: JSON.stringify({
      headRefOid: HEAD,
      body: BODY,
      labels: [],
      files: paths.map((path) => ({ path })),
    }),
  },
});

const input = (commands: string[]): EvidenceInput => ({
  pr: 2192,
  repo: "corekraft/kore",
  root: "/repo",
  commands,
  env: {},
  sign: (body) => ({ body }),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(runCommands).mockResolvedValue([
    { command: KB, code: 0, output: "ok\n" },
  ]);
  vi.mocked(profileOf).mockReturnValue(DOCS);
  vi.mocked(changeOf).mockResolvedValue({ docsOnly: true, structural: false });
});

describe("writeEvidence reads a docs-only change from the PR's changed paths", () => {
  it("reads the change from the PR's paths, and writes the docs profile's stated Proof skip", async () => {
    const runner = new FakeRunner([view(["README.md"])]);
    await writeEvidence(runner, input([KB]));
    expect(vi.mocked(changeOf)).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ pr: 2192 }),
      ["README.md"],
    );
    expect(vi.mocked(profileOf)).toHaveBeenCalledWith([], BODY, {
      docsOnly: true,
      structural: false,
    });
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith(
      expect.objectContaining({ proofSkip: NO_PROOF_SKIP }),
    );
  });

  it("gives the profile each --run, so a docs profile sees its kb-check Run", async () => {
    await writeEvidence(new FakeRunner([view(["README.md"])]), input([KB]));
    expect(vi.mocked(missingPartsOf)).toHaveBeenCalledWith(
      DOCS,
      expect.objectContaining({ commands: [KB] }),
    );
  });
});
