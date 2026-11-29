import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { contractReady, contractRuns } from "./contract.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import { writeEvidence, type EvidenceInput } from "./write.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
  type Run,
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
vi.mock("./contract.js", () => ({
  contractReady: vi.fn(),
  contractRuns: vi.fn(),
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
const SITE = { pr: PR, root: ROOT };
const HEAD_CHECKOUT = `${ROOT}/.kore/evidence/pr-2198-0123456789ab`;
const ENV = { PATH: "/usr/bin", KORE_ROOT: "/elsewhere" };
const BODY =
  "Summary of the change.\n\nRefs #2198\nSafety pattern: no-behaviour-change\n";
const MERMAID = "graph TD\n  A --> B\n";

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

const callsTo = (runner: FakeRunner, command: string) =>
  runner.calls.filter((call) => call.command === command);

const postedEdits = (runner: FakeRunner) =>
  callsTo(runner, "gh").filter((call) => call.args[1] === "edit");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(digestOf).mockReturnValue("sha256:digest");
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue("## Evidence\n");
  vi.mocked(spliceSection).mockReturnValue({ body: "spliced" });
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
  vi.mocked(checkoutDir).mockReturnValue(HEAD_CHECKOUT);
  vi.mocked(addCheckout).mockResolvedValue(undefined);
  vi.mocked(removeCheckout).mockResolvedValue(undefined);
  vi.mocked(runCommands).mockResolvedValue([HEAD_RUN]);
  vi.mocked(mergeBaseOf).mockResolvedValue(MERGE_BASE);
  vi.mocked(runAtMergeBase).mockResolvedValue({
    base: MERGE_BASE,
    applied: [],
    runs: [],
  });
  vi.mocked(profileOf).mockReturnValue(CONTRACT);
  vi.mocked(missingPartsOf).mockReturnValue([]);
  vi.mocked(briefOf).mockReturnValue(undefined);
  vi.mocked(contractReady).mockResolvedValue(undefined);
  vi.mocked(contractRuns).mockResolvedValue([RENDER]);
});

describe("writeEvidence refuses a contract whose renders cannot run, before anything runs", () => {
  it("refuses, and runs and posts nothing, when the kore CLI is not built", async () => {
    vi.mocked(contractReady).mockRejectedValue(new JudgeError("no kore CLI"));
    const runner = new FakeRunner([view]);

    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      "no kore CLI",
    );

    expect(vi.mocked(contractReady)).toHaveBeenCalledWith(ROOT);
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(vi.mocked(addCheckout)).not.toHaveBeenCalled();
    expect(vi.mocked(contractRuns)).not.toHaveBeenCalled();
    expect(postedEdits(runner)).toEqual([]);
  });
});

describe("writeEvidence adds the contract's renders to the Run part", () => {
  it("reads the merge base for a contract even when no test is named", async () => {
    const runner = new FakeRunner([view]);

    await writeEvidence(runner, input(["npm test"]));

    expect(vi.mocked(mergeBaseOf)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD,
      BASE_OID,
    );
  });

  it("renders each touched overlay after the head's commands, and states both in the section", async () => {
    const runner = new FakeRunner([view]);

    const result = await writeEvidence(runner, input(["npm test"]));

    expect(vi.mocked(renderSection)).toHaveBeenCalledWith(
      expect.objectContaining({ runs: [HEAD_RUN, RENDER] }),
    );
    expect(vi.mocked(stateOf)).toHaveBeenCalledWith([HEAD_RUN, RENDER]);
    expect(result.runs).toEqual([HEAD_RUN, RENDER]);
  });

  it("gives the renders the head, the merge base, and the environment the evidence runs in", async () => {
    const runner = new FakeRunner([view]);

    await writeEvidence(runner, input(["npm test"]));

    expect(vi.mocked(contractRuns)).toHaveBeenCalledWith(runner, {
      pr: PR,
      root: ROOT,
      head: HEAD,
      mergeBase: MERGE_BASE,
      environmentVariables: ENV,
    });
  });

  it("returns the renders with the runs, so a render that differs reads as a failure", async () => {
    const differing: Run = {
      command:
        "kore platform render: the renders differ, so the contract profile is not met",
      code: 1,
      output: "diff",
    };
    vi.mocked(contractRuns).mockResolvedValue([differing]);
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

describe("writeEvidence renders nothing for a profile that is not a contract", () => {
  it("does not call the contract's refusal or render for a code profile", async () => {
    vi.mocked(profileOf).mockReturnValue(CODE);
    const runner = new FakeRunner([view]);

    await writeEvidence(runner, input(["npm test"], ["npx vitest run a"]));

    expect(vi.mocked(contractReady)).not.toHaveBeenCalled();
    expect(vi.mocked(contractRuns)).not.toHaveBeenCalled();
  });
});
