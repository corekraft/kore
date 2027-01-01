import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import { mergeBaseOf } from "./merge-base.js";
import { writeEvidence, type EvidenceInput } from "./write.js";
import { findingsOf } from "./scan.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
  type Run,
} from "./section.js";
import { postEvidenceStatus, stateOf } from "./status.js";
import { missingPartsOf, profileOf, type Profile } from "./profile.js";
import { runsOf } from "./write-runs.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("./write-runs.js", () => ({
  runsOf: vi.fn(),
}));
vi.mock("./merge-base.js", () => ({
  mergeBaseOf: vi.fn(),
  runAtMergeBase: vi.fn(),
}));
vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  findingsOf: vi.fn(),
  findingMessage: vi.fn(),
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
  missingPartsOf: vi.fn(),
  profileOf: vi.fn(),
}));

const CONTRACT: Profile = {
  name: "contract",
  from: "shape:contract",
  diagram: true,
  proof: "tests",
};
const CODE: Profile = {
  name: "code",
  from: "safety pattern no-behaviour-change",
  diagram: true,
  proof: "tests",
};

const PR = 2198;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE_OID = "fedcba9876543210fedcba9876543210fedcba98";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const ROOT = "/repo";
const BODY =
  "Summary of the change.\n\nRefs #2198\nSafety pattern: no-behaviour-change\n";
const ENV = { PATH: "/usr/bin", KORE_ROOT: "/elsewhere" };

const HEAD_RUN: Run = { command: "npm test", code: 0, output: "ok\n" };
const RENDER: Run = {
  command:
    "kore platform render --environment local --offline: the renders are byte-identical",
  code: 0,
  output: "same",
};

const view: FakeResponse = {
  match: (command, args) => command === "gh" && args[1] === "view",
  result: {
    stdout: JSON.stringify({
      headRefOid: HEAD,
      body: BODY,
      baseRefOid: BASE_OID,
      labels: [{ name: "shape:contract" }],
    }),
  },
};

const MERMAID = "graph TD\n  A --> B\n";
const input = (commands: string[], tests: string[] = []): EvidenceInput => ({
  pr: PR,
  repo: "corekraft/kore",
  root: ROOT,
  commands,
  tests,
  diagram: { path: "diagram.mmd", read: () => Promise.resolve(MERMAID) },
  env: ENV,
  sign: (body) => ({ body: `sender: the main session (pr evidence)\n${body}` }),
});

const postedEdits = (runner: FakeRunner) =>
  runner.calls.filter(
    (call) => call.command === "gh" && call.args[1] === "edit",
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(digestOf).mockReturnValue("sha256:digest");
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue("## Evidence\n");
  vi.mocked(spliceSection).mockReturnValue({ body: "spliced" });
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
  vi.mocked(findingsOf).mockReturnValue([]);
  vi.mocked(mergeBaseOf).mockResolvedValue(MERGE_BASE);
  vi.mocked(profileOf).mockReturnValue(CONTRACT);
  vi.mocked(missingPartsOf).mockReturnValue([]);
  vi.mocked(runsOf).mockResolvedValue([HEAD_RUN, RENDER]);
});

describe("writeEvidence refuses a contract whose renders cannot run, and posts nothing", () => {
  it("refuses, and posts no status, when the runs refuse the contract", async () => {
    vi.mocked(runsOf).mockRejectedValue(new JudgeError("no kore CLI"));
    const runner = new FakeRunner([view]);

    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      "no kore CLI",
    );

    expect(postedEdits(runner)).toEqual([]);
    expect(vi.mocked(postEvidenceStatus)).not.toHaveBeenCalled();
  });
});

describe("writeEvidence adds the contract's renders to the Run part", () => {
  it("reads the merge base for a contract even when no test is named", async () => {
    const runner = new FakeRunner([view]);

    await writeEvidence(runner, input(["npm test"]));

    expect(vi.mocked(mergeBaseOf)).toHaveBeenCalledWith(
      runner,
      { pr: PR, root: ROOT },
      HEAD,
      BASE_OID,
    );
  });

  it("puts the runs the contract gives after the head's commands, and states both in the section", async () => {
    const runner = new FakeRunner([view]);

    const result = await writeEvidence(runner, input(["npm test"]));

    expect(vi.mocked(renderSection)).toHaveBeenCalledWith(
      expect.objectContaining({ runs: [HEAD_RUN, RENDER] }),
    );
    expect(vi.mocked(stateOf)).toHaveBeenCalledWith(
      [HEAD_RUN, RENDER],
      undefined,
    );
    expect(result.runs).toEqual([HEAD_RUN, RENDER]);
  });

  it("hands the runs the head, the merge base, and the environment the evidence runs in", async () => {
    const runner = new FakeRunner([view]);

    await writeEvidence(runner, input(["npm test"]));

    expect(vi.mocked(runsOf)).toHaveBeenCalledWith(runner, {
      pr: PR,
      root: ROOT,
      head: HEAD,
      paths: [],
      commands: ["npm test"],
      env: ENV,
      contract: { mergeBase: MERGE_BASE },
    });
  });

  it("returns the renders with the runs, so a render that differs reads as a failure", async () => {
    const differing: Run = {
      command:
        "kore platform render: the renders differ, so the contract profile is not met",
      code: 1,
      output: "diff",
    };
    vi.mocked(runsOf).mockResolvedValue([HEAD_RUN, differing]);
    vi.mocked(stateOf).mockReturnValue("failure");
    const runner = new FakeRunner([view]);

    const result = await writeEvidence(runner, input(["npm test"]));

    expect(result.runs).toEqual([HEAD_RUN, differing]);
    expect(vi.mocked(postEvidenceStatus)).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ state: "failure" }),
    );
  });
});

describe("writeEvidence gives a profile that is not a contract no contract", () => {
  it("runs the commands without a contract for a code profile", async () => {
    vi.mocked(profileOf).mockReturnValue(CODE);
    const runner = new FakeRunner([view]);

    await writeEvidence(runner, input(["npm test"], ["npx vitest run a"]));

    const [, options] = vi.mocked(runsOf).mock.calls[0] ?? [];
    expect(options).not.toHaveProperty("contract");
  });
});
