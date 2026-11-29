import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import { writeEvidence, type EvidenceInput } from "./write.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
  type Proof,
} from "./section.js";
import { postEvidenceStatus, stateOf } from "./status.js";
import { briefOf, missingPartsOf, profileOf, type Profile } from "./profile.js";

vi.mock("./checkout.js", () => ({
  addCheckout: vi.fn(),
  checkoutDir: vi.fn(),
  removeCheckout: vi.fn(),
  runCommands: vi.fn(),
}));
vi.mock("./merge-base.js", () => ({
  mergeBaseOf: vi.fn(),
  runAtMergeBase: vi.fn(),
}));
vi.mock("./section.js", () => ({
  digestOf: vi.fn(),
  hasDeclaration: vi.fn(),
  renderSection: vi.fn(),
  spliceSection: vi.fn(),
}));
vi.mock("./status.js", () => ({
  postEvidenceStatus: vi.fn(),
  stateOf: vi.fn(),
}));
vi.mock("./profile.js", () => ({
  briefOf: vi.fn(),
  changeOf: vi.fn(async () => ({ docsOnly: false, structural: false })),
  missingPartsOf: vi.fn(),
  profileOf: vi.fn(),
}));

const CODE: Profile = {
  name: "code",
  from: "safety pattern no-behaviour-change",
  diagram: true,
  proof: "tests",
};

const DIGEST = `sha256:${"b".repeat(64)}`;
const PR = 2192;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE_OID = "fedcba9876543210fedcba9876543210fedcba98";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const ROOT = "/repo";
const SITE = { pr: PR, root: ROOT };
const HEAD_CHECKOUT = `${ROOT}/.kore/evidence/pr-2192-0123456789ab`;
const REPO = "corekraft/kore";
const BODY =
  "Summary of the change.\n\nRefs #2192\nSafety pattern: no-behaviour-change\n";
const SECTION = "## Evidence (stubbed section)\n";
const SPLICED = "Summary of the change.\n\n## Evidence\n\nRefs #2192\n";

const VERDICT_PROOF: Proof = {
  base: MERGE_BASE,
  applied: ["src/evidence/cluster.spec.ts"],
  runs: [
    {
      command: "npx vitest run fails",
      code: 1,
      output: "AssertionError\n",
      verdict: "proves",
    },
    {
      command: "npx vitest run passes",
      code: 0,
      output: "ok\n",
      verdict: "passes",
    },
    {
      command: "npx vitest run import",
      code: 1,
      output: "Cannot find module './new.js'\n",
      verdict: "not-enough",
    },
  ],
};

const view = (labels: string[] = []): FakeResponse => ({
  match: (command, args) => command === "gh" && args[1] === "view",
  result: {
    stdout: JSON.stringify({
      headRefOid: HEAD,
      body: BODY,
      baseRefOid: BASE_OID,
      labels: labels.map((name) => ({ name })),
    }),
  },
});

// A diagram and a named test, the parts the stubbed code profile needs.
const MERMAID = "graph TD\n  A --> B\n";
const input = (
  commands: string[],
  tests: string[] = ["npx vitest run a"],
): EvidenceInput => ({
  pr: PR,
  repo: REPO,
  root: ROOT,
  commands,
  tests,
  diagram: { path: "diagram.mmd", read: () => Promise.resolve(MERMAID) },
  env: {},
  sign: (body) => ({ body: `sender: the main session (pr evidence)\n${body}` }),
});

const callsTo = (runner: FakeRunner, command: string) =>
  runner.calls.filter((call) => call.command === command);

const postedEdits = (runner: FakeRunner) =>
  callsTo(runner, "gh").filter((call) => call.args[1] === "edit");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(digestOf).mockReturnValue(DIGEST);
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue(SECTION);
  vi.mocked(spliceSection).mockReturnValue({ body: SPLICED });
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
  vi.mocked(checkoutDir).mockReturnValue(HEAD_CHECKOUT);
  vi.mocked(addCheckout).mockResolvedValue(undefined);
  vi.mocked(removeCheckout).mockResolvedValue(undefined);
  vi.mocked(runCommands).mockResolvedValue([
    { command: "npm test", code: 0, output: "" },
  ]);
  vi.mocked(mergeBaseOf).mockResolvedValue(MERGE_BASE);
  vi.mocked(runAtMergeBase).mockResolvedValue(VERDICT_PROOF);
  vi.mocked(profileOf).mockReturnValue(CODE);
  vi.mocked(missingPartsOf).mockReturnValue([]);
  vi.mocked(briefOf).mockReturnValue(undefined);
});

describe("writeEvidence takes the merge base of the head and the PR's base", () => {
  it("reads the merge base from the head and the base commit the PR reads, in this checkout", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(
      runner,
      input(["npm test"], ["npx vitest run cluster"]),
    );
    expect(vi.mocked(mergeBaseOf)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD,
      BASE_OID,
    );
  });

  it("refuses before any command runs when the merge base is not in this checkout", async () => {
    vi.mocked(mergeBaseOf).mockRejectedValue(
      new JudgeError(
        "Cannot find the merge base of the head 0123456789ab and the base of PR #2192 in this checkout, so no named test ran. Fetch the PR's base branch into this checkout, then rerun harness pr evidence.",
      ),
    );
    const runner = new FakeRunner([view()]);
    await expect(
      writeEvidence(runner, input(["npm test"], ["npx vitest run cluster"])),
    ).rejects.toThrow(/Fetch the PR's base branch/);
    expect(vi.mocked(addCheckout)).not.toHaveBeenCalled();
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(vi.mocked(runAtMergeBase)).not.toHaveBeenCalled();
    expect(postedEdits(runner)).toEqual([]);
  });
});

describe("writeEvidence hands the named tests to the merge base with the head's paths", () => {
  it("runs the named tests at the merge base, with the head and the merge base it found", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(
      runner,
      input(["npm test"], ["npx vitest run cluster"]),
    );
    expect(vi.mocked(runAtMergeBase)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD,
      MERGE_BASE,
      ["npx vitest run cluster"],
    );
  });
});

describe("writeEvidence hands each named test's verdict to the section", () => {
  it("passes each test's run and its verdict into the section, and returns them with the base", async () => {
    const runner = new FakeRunner([view()]);
    const result = await writeEvidence(
      runner,
      input(
        ["npm test"],
        [
          "npx vitest run fails",
          "npx vitest run passes",
          "npx vitest run import",
        ],
      ),
    );
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "" }],
      diagram: MERMAID,
      proof: VERDICT_PROOF,
    });
    expect(result.proof).toEqual(VERDICT_PROOF);
  });

  it("does no merge-base work and renders no proof when no test is named, for a decision", async () => {
    vi.mocked(runCommands).mockResolvedValue([
      { command: "npm test", code: 0, output: "ok\n" },
    ]);
    vi.mocked(profileOf).mockReturnValue({
      name: "decision",
      from: "shape:decision",
      diagram: false,
      proof: "brief",
    });
    vi.mocked(briefOf).mockReturnValue(2192);
    const runner = new FakeRunner([view(["shape:decision"])]);
    const result = await writeEvidence(runner, input(["npm test"], []));
    expect(vi.mocked(profileOf).mock.calls[0]?.[0]).toEqual(["shape:decision"]);
    expect(vi.mocked(briefOf)).toHaveBeenCalledWith(BODY);
    expect(vi.mocked(mergeBaseOf)).not.toHaveBeenCalled();
    expect(vi.mocked(runAtMergeBase)).not.toHaveBeenCalled();
    expect(result.proof).toBeUndefined();
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
      diagram: MERMAID,
      brief: 2192,
    });
  });
});

describe("writeEvidence writes the Proof part its profile gives", () => {
  it("refuses a part the profile finds missing, naming it, before any command runs", async () => {
    vi.mocked(missingPartsOf).mockReturnValue(["MISSING PROOF."]);
    const runner = new FakeRunner([view()]);
    await expect(
      writeEvidence(runner, input(["npm test"], [])),
    ).rejects.toThrow(
      "harness pr evidence refuses to write the Evidence section of PR #2192, so nothing ran or was posted. MISSING PROOF.",
    );
    expect(vi.mocked(missingPartsOf)).toHaveBeenCalledWith(CODE, {
      diagram: true,
      tests: [],
      commands: ["npm test"],
      body: BODY,
    });
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(postedEdits(runner)).toEqual([]);
  });

  it("states that a live proof's outcome is recorded on kore-vps, in place of a Proof part", async () => {
    vi.mocked(profileOf).mockReturnValue({
      name: "live-proof",
      from: "shape:live-proof",
      diagram: false,
      proof: "outcome",
    });
    const runner = new FakeRunner([view(["shape:live-proof"])]);
    await writeEvidence(runner, input(["npm test"], []));
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "" }],
      diagram: MERMAID,
      proofSkip:
        "Skipped: the live-proof outcome this change is gated on is recorded on kore-vps, not in this section (ADR 0194).",
    });
  });
});

describe("writeEvidence refuses a --diagram file that holds no diagram", () => {
  const withDiagram = (read: (path: string) => Promise<string>) => ({
    ...input(["npm test"]),
    diagram: { path: "diagram.mmd", read },
  });

  it("names the file and why it could not be read, and runs nothing", async () => {
    const runner = new FakeRunner([view()]);
    await expect(
      writeEvidence(
        runner,
        withDiagram(() => Promise.reject(new Error("ENOENT: no such file"))),
      ),
    ).rejects.toThrow(
      "harness pr evidence could not read the --diagram file diagram.mmd: ENOENT: no such file. Write the Mermaid diagram into that file, then rerun.",
    );
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(postedEdits(runner)).toEqual([]);
  });

  it("refuses a file that holds only whitespace, and runs nothing", async () => {
    const runner = new FakeRunner([view()]);
    await expect(
      writeEvidence(
        runner,
        withDiagram(() => Promise.resolve("  \n")),
      ),
    ).rejects.toThrow(
      "The --diagram file diagram.mmd is empty, so it holds no diagram. Write the Mermaid diagram into it, then rerun harness pr evidence.",
    );
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(postedEdits(runner)).toEqual([]);
  });
});
