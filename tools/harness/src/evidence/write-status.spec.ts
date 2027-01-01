import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import { writeEvidence, type EvidenceInput } from "./write.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  runSectionOf,
  spliceSection,
} from "./section.js";
import { postEvidenceStatus, runStatusOf, stateOf } from "./status.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import { missingPartsOf, profileOf } from "./profile.js";
import { runsOf } from "./write-runs.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("./write-runs.js", () => ({
  runsOf: vi.fn(),
}));
vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  findingsOf: vi.fn(() => []),
  findingMessage: vi.fn(),
}));
vi.mock("./section.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./section.js")>()),
  digestOf: vi.fn(),
  hasDeclaration: vi.fn(),
  renderSection: vi.fn(),
  runSectionOf: vi.fn(),
  spliceSection: vi.fn(),
}));
vi.mock("./status.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./status.js")>()),
  postEvidenceStatus: vi.fn(),
  runStatusOf: vi.fn(),
  stateOf: vi.fn(),
}));
vi.mock("./merge-base.js", () => ({
  mergeBaseOf: vi.fn(),
  runAtMergeBase: vi.fn(),
}));
vi.mock("./profile.js", () => ({
  briefOf: vi.fn(),
  changeOf: vi.fn(async () => ({ docsOnly: false, structural: false })),
  missingPartsOf: vi.fn(),
  profileOf: vi.fn(),
}));

const PR = 2192;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
const REPO = "corekraft/kore";
const SECTION = "## Evidence (stubbed section)\n";
const SPLICED = "Summary of the change.\n\n## Evidence\n\nRefs #2192\n";
const DIGEST = `sha256:${"b".repeat(64)}`;
const PASSING = { command: "npm test", code: 0, output: "ok\n" };

const view = (): FakeResponse => ({
  match: (command, args) => command === "gh" && args[1] === "view",
  result: {
    stdout: JSON.stringify({
      headRefOid: HEAD,
      body: "Summary.\nSafety pattern: no-behaviour-change\n",
    }),
  },
});

const input = (commands: string[]): EvidenceInput => ({
  pr: PR,
  repo: REPO,
  root: ROOT,
  commands,
  tests: ["npx vitest run a"],
  diagram: { path: "diagram.mmd", read: () => Promise.resolve("graph TD\n") },
  env: {},
  sign: (body) => ({ body }),
});

const postedBodies = (runner: FakeRunner) =>
  runner.calls.filter(
    (call) => call.command === "gh" && call.args[1] === "edit",
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(profileOf).mockReturnValue({
    name: "code",
    from: "safety pattern no-behaviour-change",
    diagram: true,
    proof: "tests",
  });
  vi.mocked(missingPartsOf).mockReturnValue([]);
  vi.mocked(renderSection).mockReturnValue(SECTION);
  vi.mocked(runSectionOf).mockReturnValue({});
  vi.mocked(spliceSection).mockReturnValue({ body: SPLICED });
  vi.mocked(digestOf).mockReturnValue(DIGEST);
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
  vi.mocked(runStatusOf).mockReturnValue({});
  vi.mocked(runsOf).mockResolvedValue([PASSING]);
  vi.mocked(mergeBaseOf).mockResolvedValue(
    "1111222233334444555566667777888899990000",
  );
  vi.mocked(runAtMergeBase).mockResolvedValue({
    base: "1111222233334444555566667777888899990000",
    applied: [],
    runs: [],
  });
});

describe("writeEvidence binds the section to its head with a kore/evidence status", () => {
  it("posts the status for the head with the state of the runs and the digest of the section", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, input(["npm test"]));
    expect(vi.mocked(digestOf)).toHaveBeenCalledWith(SECTION);
    expect(vi.mocked(postEvidenceStatus)).toHaveBeenCalledWith(runner, {
      pr: PR,
      repo: REPO,
      root: ROOT,
      head: HEAD,
      state: "success",
      digest: DIGEST,
    });
  });

  it("reads the state from the runs it wrote, so a failing command yields a failure status", async () => {
    const failing = { command: "npm run lint", code: 1, output: "bad\n" };
    vi.mocked(runsOf).mockResolvedValue([failing]);
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, input(["npm run lint"]));
    expect(vi.mocked(stateOf)).toHaveBeenCalledWith([failing], undefined);
  });

  it("posts no status when the body edit fails, so a status never names a body that is not there", async () => {
    const runner = new FakeRunner([
      view(),
      {
        match: (command, args) => command === "gh" && args[1] === "edit",
        result: { code: 1, stderr: "no edit" },
      },
    ]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /gh pr edit failed/,
    );
    expect(vi.mocked(postEvidenceStatus)).not.toHaveBeenCalled();
  });

  it("lets a status post that fails name itself, after the body is written", async () => {
    const runner = new FakeRunner([view()]);
    vi.mocked(postEvidenceStatus).mockRejectedValue(
      new JudgeError("no status"),
    );
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      "no status",
    );
    expect(postedBodies(runner)).toHaveLength(1);
  });
});

it("asks the section and the status to fail a run that ran no test, when told such a run fails", async () => {
  await writeEvidence(new FakeRunner([view()]), {
    ...input(["npm test"]),
    noTestFails: true,
  });

  expect(vi.mocked(renderSection).mock.calls[0]?.[0]).toMatchObject({
    noTestFails: true,
  });
  expect(vi.mocked(stateOf).mock.calls[0]?.[1]).toEqual([]);
});

describe("writeEvidence hands the environment's run facts to its section and status", () => {
  const RUN_URL = "https://github.com/corekraft/kore/actions/runs/4242";
  const ACTIONS_ENV = {
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_REPOSITORY: "corekraft/kore",
    GITHUB_RUN_ID: "4242",
    GITHUB_REF: "refs/heads/main",
  };

  it("hands the run link and main start to the Evidence section", async () => {
    vi.mocked(runSectionOf).mockReturnValue({
      runLink: RUN_URL,
      startedFromMain: true,
    });
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, { ...input(["npm test"]), env: ACTIONS_ENV });
    expect(runSectionOf).toHaveBeenCalledWith(ACTIONS_ENV);
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith(
      expect.objectContaining({ runLink: RUN_URL, startedFromMain: true }),
    );
  });

  it("links the kore/evidence status to the run", async () => {
    vi.mocked(runStatusOf).mockReturnValue({ targetUrl: RUN_URL });
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, { ...input(["npm test"]), env: ACTIONS_ENV });
    expect(runStatusOf).toHaveBeenCalledWith(ACTIONS_ENV);
    expect(vi.mocked(postEvidenceStatus)).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ targetUrl: RUN_URL }),
    );
  });

  it("hands no run link or target url to a local run with no Actions facts", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, input(["npm test"]));
    const section = vi.mocked(renderSection).mock.calls[0]?.[0];
    expect(section).not.toHaveProperty("runLink");
    const status = vi.mocked(postEvidenceStatus).mock.calls[0]?.[1];
    expect(status).not.toHaveProperty("targetUrl");
  });
});
