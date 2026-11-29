import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { RunOptions, RunResult, Runner } from "../runtime/index.js";
import { BODY_LIMIT, writeEvidence, type EvidenceInput } from "./write.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import { findingMessage, findingsOf, type Finding } from "./scan.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
} from "./section.js";
import { postEvidenceStatus, stateOf } from "./status.js";

// The judge barrel loads every judge module; the unit takes only its error class (#2381).
vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
}));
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
vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  findingsOf: vi.fn(),
  findingMessage: vi.fn(),
}));
vi.mock("./status.js", () => ({
  postEvidenceStatus: vi.fn(),
  stateOf: vi.fn(),
}));
vi.mock("./profile.js", () => ({
  briefOf: vi.fn(),
  missingPartsOf: vi.fn(() => []),
  profileOf: vi.fn(() => ({
    name: "code",
    from: "safety pattern no-behaviour-change",
  })),
}));

interface FakeResponse {
  match: (command: string, args: readonly string[]) => boolean;
  result: Partial<RunResult>;
}

// The testing barrel's FakeRunner, kept here: that barrel loads every fixture in the package, over this spec's budget (#2381).
class FakeRunner implements Runner {
  readonly calls: {
    command: string;
    args: readonly string[];
    options: RunOptions | undefined;
  }[] = [];

  constructor(private readonly responses: readonly FakeResponse[]) {}

  run(
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult> {
    this.calls.push({ command, args, options });
    const hit = this.responses.find((r) => r.match(command, args));
    return Promise.resolve({ stdout: "", stderr: "", code: 0, ...hit?.result });
  }
}

const DIGEST = `sha256:${"b".repeat(64)}`;
const PR = 2192;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
const SITE = { pr: PR, root: ROOT };
const CHECKOUT = `${ROOT}/.kore/evidence/pr-2192-0123456789ab`;
const REPO = "corekraft/kore";
const BODY =
  "Summary of the change.\n\nRefs #2192\nSafety pattern: no-behaviour-change\n";
const SECTION = "## Evidence (stubbed section)\n";
const SPLICED = "Summary of the change.\n\n## Evidence\n\nRefs #2192\n";
// A token-shaped fake, joined at run time so the literal never sits in the repository for the secret scan.
const RAW = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");

const view = (body = BODY): FakeResponse => ({
  match: (command, args) => command === "gh" && args[1] === "view",
  result: { stdout: JSON.stringify({ headRefOid: HEAD, body }) },
});

// The code profile, which BODY's no-behaviour-change pattern gives, needs a diagram and a named test.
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
  sign: (body) => ({ body: `sender: the main session (pr evidence)\n${body}` }),
});

const callsTo = (runner: FakeRunner, command: string) =>
  runner.calls.filter((call) => call.command === command);

const postedBodies = (runner: FakeRunner) =>
  callsTo(runner, "gh")
    .filter((call) => call.args[1] === "edit")
    .map((call) => call.options?.input);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(digestOf).mockReturnValue(DIGEST);
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue(SECTION);
  vi.mocked(spliceSection).mockReturnValue({ body: SPLICED });
  vi.mocked(findingsOf).mockReturnValue([]);
  vi.mocked(findingMessage).mockReturnValue("FINDING MESSAGE");
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
  vi.mocked(checkoutDir).mockReturnValue(CHECKOUT);
  vi.mocked(addCheckout).mockResolvedValue(undefined);
  vi.mocked(removeCheckout).mockResolvedValue(undefined);
  vi.mocked(runCommands).mockResolvedValue([
    { command: "npm test", code: 0, output: "ok\n" },
  ]);
  vi.mocked(mergeBaseOf).mockResolvedValue(
    "1111222233334444555566667777888899990000",
  );
  vi.mocked(runAtMergeBase).mockResolvedValue({
    base: "1111222233334444555566667777888899990000",
    applied: [],
    runs: [],
  });
});

describe("writeEvidence runs each command in a clean checkout of the head", () => {
  it("adds a detached checkout of the head, runs each command there and removes it after", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, input(["npm test"]));
    expect(vi.mocked(checkoutDir)).toHaveBeenCalledWith(SITE, "", HEAD);
    expect(vi.mocked(addCheckout)).toHaveBeenCalledWith(
      runner,
      SITE,
      CHECKOUT,
      HEAD,
      "head",
    );
    expect(vi.mocked(runCommands)).toHaveBeenCalledWith(runner, CHECKOUT, [
      "npm test",
    ]);
    expect(vi.mocked(removeCheckout)).toHaveBeenCalledWith(
      runner,
      SITE,
      CHECKOUT,
    );
    const ran = vi.mocked(runCommands).mock.invocationCallOrder[0] ?? 0;
    const removed = vi.mocked(removeCheckout).mock.invocationCallOrder[0] ?? 0;
    expect(removed).toBeGreaterThan(ran);
  });

  it("never runs a command in the root, which is the writer's own worktree", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, input(["npm test"]));
    for (const [, dir] of vi.mocked(runCommands).mock.calls) {
      expect(dir).not.toBe(ROOT);
    }
  });
});

describe("writeEvidence hands the section and the body to their owners", () => {
  it("renders the head and the runs into the section, and splices it into the body the PR has", async () => {
    const runner = new FakeRunner([view()]);
    await writeEvidence(runner, input(["npm test"]));
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith(
      expect.objectContaining({
        head: HEAD,
        runs: [{ command: "npm test", code: 0, output: "ok\n" }],
        diagram: MERMAID,
      }),
    );
    expect(vi.mocked(spliceSection)).toHaveBeenCalledWith(BODY, SECTION);
  });

  it("posts the spliced body, signed, to the PR's body by file", async () => {
    const runner = new FakeRunner([view()]);
    const result = await writeEvidence(runner, input(["npm test"]));
    const edit = callsTo(runner, "gh").find((call) => call.args[1] === "edit");
    expect(edit?.args).toEqual([
      "pr",
      "edit",
      "2192",
      "--repo",
      REPO,
      "--body-file",
      "-",
    ]);
    expect(postedBodies(runner)).toEqual([
      `sender: the main session (pr evidence)\n${SPLICED}`,
    ]);
    expect(result).toMatchObject({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
      profile: { name: "code", from: "safety pattern no-behaviour-change" },
    });
  });

  it("keeps a failing command's evidence, reports its exit code, and still posts", async () => {
    vi.mocked(runCommands).mockResolvedValue([
      { command: "npm run lint", code: 1, output: "lint failed\n" },
    ]);
    const runner = new FakeRunner([view()]);
    const result = await writeEvidence(runner, input(["npm run lint"]));
    expect(result.runs).toEqual([
      { command: "npm run lint", code: 1, output: "lint failed\n" },
    ]);
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith(
      expect.objectContaining({
        head: HEAD,
        runs: [{ command: "npm run lint", code: 1, output: "lint failed\n" }],
      }),
    );
    expect(vi.mocked(stateOf)).toHaveBeenCalledWith(result.runs);
    expect(postedBodies(runner)).toHaveLength(1);
  });
});

describe("writeEvidence refuses before running or posting", () => {
  it("refuses a body with no Safety pattern line before any command runs", async () => {
    vi.mocked(hasDeclaration).mockReturnValue(false);
    const runner = new FakeRunner([view("Summary only.\n")]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /no Safety pattern line/,
    );
    expect(vi.mocked(hasDeclaration)).toHaveBeenCalledWith("Summary only.\n");
    expect(vi.mocked(addCheckout)).not.toHaveBeenCalled();
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(postedBodies(runner)).toEqual([]);
  });

  it("names the gh failure when the PR cannot be read, and runs nothing", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "gh" && args[1] === "view",
        result: { code: 1, stderr: "no PR" },
      },
    ]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      "gh pr view failed for PR #2192: no PR",
    );
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
  });

  it("names a head that cannot be checked out, and runs nothing", async () => {
    vi.mocked(addCheckout).mockRejectedValue(
      new JudgeError(
        "Cannot check out the head 0123456789ab of PR #2192: bad object. Fetch the head commit into this checkout, then rerun harness pr evidence.",
      ),
    );
    const runner = new FakeRunner([view()]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /Fetch the head commit/,
    );
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(vi.mocked(removeCheckout)).not.toHaveBeenCalled();
  });
});

describe("writeEvidence posts nothing it cannot stand behind", () => {
  it("posts nothing when the secret scan finds a secret, and passes the finding's message on", async () => {
    const finding: Finding = { detector: "Github", raw: RAW };
    vi.mocked(findingsOf).mockReturnValue([finding]);
    vi.mocked(runCommands).mockResolvedValue([
      { command: "npm test", code: 0, output: `token ${RAW}\n` },
    ]);
    const runner = new FakeRunner([
      view(),
      {
        match: (command) => command === "trufflehog",
        result: { code: 183, stdout: "SCAN OUTPUT\n" },
      },
    ]);
    const failure = await writeEvidence(runner, input(["npm test"])).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as Error).message).toBe("FINDING MESSAGE");
    expect(vi.mocked(findingsOf)).toHaveBeenCalledWith("SCAN OUTPUT\n");
    expect(vi.mocked(findingMessage)).toHaveBeenCalledWith(
      `sender: the main session (pr evidence)\n${SPLICED}`,
      finding,
    );
    expect(postedBodies(runner)).toEqual([]);
    expect(vi.mocked(postEvidenceStatus)).not.toHaveBeenCalled();
  });

  it("posts nothing when the scanner cannot run, rather than posting unscanned", async () => {
    const runner = new FakeRunner([
      view(),
      {
        match: (command) => command === "trufflehog",
        result: { code: 127, stderr: "not found" },
      },
    ]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /could not scan the body \(exit 127\)/,
    );
    expect(postedBodies(runner)).toEqual([]);
  });

  it("posts nothing when the body would pass GitHub's limit, and never reaches the scan", async () => {
    vi.mocked(spliceSection).mockReturnValue({
      body: "x".repeat(BODY_LIMIT),
    });
    const runner = new FakeRunner([view()]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      `over GitHub's ${BODY_LIMIT}-character limit`,
    );
    expect(callsTo(runner, "trufflehog")).toEqual([]);
    expect(postedBodies(runner)).toEqual([]);
  });
});
