import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import { BODY_LIMIT, writeEvidence, type EvidenceInput } from "./write.js";
import { findingMessage, findingsOf, type Finding } from "./scan.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
} from "./section.js";

vi.mock("./section.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./section.js")>()),
  renderSection: vi.fn(),
  hasDeclaration: vi.fn(),
  spliceSection: vi.fn(),
}));
vi.mock("./scan.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scan.js")>()),
  findingsOf: vi.fn(),
  findingMessage: vi.fn(),
}));

const PR = 2192;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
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

const bash = (
  command: string,
  result: { stdout?: string; code?: number },
): FakeResponse => ({
  match: (name, args) => name === "bash" && args[1] === `exec 2>&1\n${command}`,
  result: { stdout: result.stdout ?? "", code: result.code ?? 0 },
});

const input = (commands: string[]): EvidenceInput => ({
  pr: PR,
  repo: REPO,
  root: ROOT,
  commands,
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
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue(SECTION);
  vi.mocked(spliceSection).mockReturnValue({ body: SPLICED });
  vi.mocked(findingsOf).mockReturnValue([]);
  vi.mocked(findingMessage).mockReturnValue("FINDING MESSAGE");
});

describe("writeEvidence runs each command in a clean checkout of the head", () => {
  it("adds a detached checkout of the head, runs each command there and removes it after", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
    await writeEvidence(runner, input(["npm test"]));
    const add = runner.calls.find(
      (call) => call.command === "git" && call.args[0] === "worktree",
    );
    expect(add?.args).toEqual(["worktree", "add", "--detach", CHECKOUT, HEAD]);
    expect(callsTo(runner, "bash").map((call) => call.options?.cwd)).toEqual([
      CHECKOUT,
    ]);
    const run = runner.calls.findIndex((call) => call.command === "bash");
    const remove = runner.calls.findIndex(
      (call) => call.command === "git" && call.args[1] === "remove",
    );
    expect(runner.calls[remove]?.args).toEqual([
      "worktree",
      "remove",
      "--force",
      CHECKOUT,
    ]);
    expect(remove).toBeGreaterThan(run);
  });

  it("never runs a command in the root, which is the writer's own worktree", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
    await writeEvidence(runner, input(["npm test"]));
    for (const call of callsTo(runner, "bash")) {
      expect(call.options?.cwd).not.toBe(ROOT);
    }
  });
});

describe("writeEvidence hands the section and the body to their owners", () => {
  it("renders the head and the runs into the section, and splices it into the body the PR has", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
    await writeEvidence(runner, input(["npm test"]));
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    expect(vi.mocked(spliceSection)).toHaveBeenCalledWith(BODY, SECTION);
  });

  it("posts the spliced body, signed, to the PR's body by file", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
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
    expect(result).toEqual({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
  });

  it("keeps a failing command's evidence, reports its exit code, and still posts", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm run lint", { stdout: "lint failed\n", code: 1 }),
    ]);
    const result = await writeEvidence(runner, input(["npm run lint"]));
    expect(result.runs).toEqual([
      { command: "npm run lint", code: 1, output: "lint failed\n" },
    ]);
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm run lint", code: 1, output: "lint failed\n" }],
    });
    expect(statusCalls(runner)[0]?.args).toContain("state=failure");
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
    expect(callsTo(runner, "bash")).toEqual([]);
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
    expect(callsTo(runner, "bash")).toEqual([]);
  });

  it("names a head that cannot be checked out, and runs nothing", async () => {
    const runner = new FakeRunner([
      view(),
      {
        match: (command, args) =>
          command === "git" && args[0] === "worktree" && args[1] === "add",
        result: { code: 128, stderr: "bad object" },
      },
    ]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /Fetch the head commit/,
    );
    expect(callsTo(runner, "bash")).toEqual([]);
  });
});

describe("writeEvidence posts nothing it cannot stand behind", () => {
  it("posts nothing when the secret scan finds a secret, and passes the finding's message on", async () => {
    const finding: Finding = { detector: "Github", raw: RAW };
    vi.mocked(findingsOf).mockReturnValue([finding]);
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: `token ${RAW}\n` }),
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
    expect(statusCalls(runner)).toEqual([]);
  });

  it("posts nothing when the scanner cannot run, rather than posting unscanned", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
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
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      `over GitHub's ${BODY_LIMIT}-character limit`,
    );
    expect(callsTo(runner, "trufflehog")).toEqual([]);
    expect(postedBodies(runner)).toEqual([]);
  });
});

const statusCalls = (runner: FakeRunner) =>
  callsTo(runner, "gh").filter((call) => call.args[0] === "api");

describe("writeEvidence binds the section to its head with a kore/evidence status", () => {
  it("posts the status on the head after the body, carrying the digest of the section", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
    await writeEvidence(runner, input(["npm test"]));
    expect(runner.calls.at(-1)?.args[0]).toBe("api");
    expect(statusCalls(runner).map((call) => call.args)).toEqual([
      [
        "api",
        "--method",
        "POST",
        `repos/${REPO}/statuses/${HEAD}`,
        "-f",
        "state=success",
        "-f",
        "context=kore/evidence",
        "-f",
        `description=${digestOf(SECTION)}`,
      ],
    ]);
  });

  it("names a status post that fails, after the body is written, so a rerun can post it", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
      {
        match: (command, args) => command === "gh" && args[0] === "api",
        result: { code: 1, stderr: "forbidden" },
      },
    ]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /forbidden/,
    );
    expect(postedBodies(runner)).toHaveLength(1);
  });
});
