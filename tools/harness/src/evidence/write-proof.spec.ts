import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import { writeEvidence, type EvidenceInput } from "./write.js";
import {
  digestOf,
  hasDeclaration,
  renderSection,
  spliceSection,
} from "./section.js";
import { postEvidenceStatus, stateOf } from "./status.js";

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

const DIGEST = `sha256:${"b".repeat(64)}`;
const PR = 2192;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE_OID = "fedcba9876543210fedcba9876543210fedcba98";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const ROOT = "/repo";
const HEAD_CHECKOUT = `${ROOT}/.kore/evidence/pr-2192-0123456789ab`;
const BASE_CHECKOUT = `${ROOT}/.kore/evidence/pr-2192-base-111122223333`;
const REPO = "corekraft/kore";
const BODY =
  "Summary of the change.\n\nRefs #2192\nSafety pattern: no-behaviour-change\n";
const SECTION = "## Evidence (stubbed section)\n";
const SPLICED = "Summary of the change.\n\n## Evidence\n\nRefs #2192\n";

const view = (): FakeResponse => ({
  match: (command, args) => command === "gh" && args[1] === "view",
  result: {
    stdout: JSON.stringify({
      headRefOid: HEAD,
      body: BODY,
      baseRefOid: BASE_OID,
    }),
  },
});

const git = (
  name: string,
  result: { stdout?: string; code?: number; stderr?: string },
): FakeResponse => ({
  match: (command, args) => command === "git" && args[0] === name,
  result: { stdout: "", code: 0, ...result },
});

const bash = (
  command: string,
  result: { stdout?: string; code?: number },
): FakeResponse => ({
  match: (name, args) => name === "bash" && args[1] === `exec 2>&1\n${command}`,
  result: { stdout: result.stdout ?? "", code: result.code ?? 0 },
});

const input = (commands: string[], tests: string[] = []): EvidenceInput => ({
  pr: PR,
  repo: REPO,
  root: ROOT,
  commands,
  tests,
  sign: (body) => ({ body: `sender: the main session (pr evidence)\n${body}` }),
});

const VERDICT_PROOF = {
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

const callsTo = (runner: FakeRunner, command: string) =>
  runner.calls.filter((call) => call.command === command);

const gitCalls = (runner: FakeRunner, name: string) =>
  callsTo(runner, "git").filter((call) => call.args[0] === name);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(digestOf).mockReturnValue(DIGEST);
  vi.mocked(hasDeclaration).mockReturnValue(true);
  vi.mocked(renderSection).mockReturnValue(SECTION);
  vi.mocked(spliceSection).mockReturnValue({ body: SPLICED });
  vi.mocked(stateOf).mockReturnValue("success");
  vi.mocked(postEvidenceStatus).mockResolvedValue(undefined);
});

describe("writeEvidence takes the merge base of the head and the PR's base", () => {
  it("names the merge base of the head and the base commit the PR reads", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
      git("diff", { stdout: "src/evidence/cluster.spec.ts\n" }),
      bash("npx vitest run cluster", { code: 1, stdout: "AssertionError\n" }),
    ]);
    await writeEvidence(
      runner,
      input(["npm test"], ["npx vitest run cluster"]),
    );
    expect(gitCalls(runner, "merge-base")[0]).toMatchObject({
      args: ["merge-base", HEAD, BASE_OID],
      options: { cwd: ROOT },
    });
  });

  it("refuses before any command runs when the merge base is not in this checkout", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", {
        code: 1,
        stderr: "fatal: Not a valid object name",
      }),
    ]);
    await expect(
      writeEvidence(runner, input(["npm test"], ["npx vitest run cluster"])),
    ).rejects.toThrow(/Fetch the PR's base branch/);
    expect(callsTo(runner, "bash")).toEqual([]);
    expect(gitCalls(runner, "worktree")).toEqual([]);
    expect(callsTo(runner, "gh").filter((c) => c.args[1] === "edit")).toEqual(
      [],
    );
  });
});

describe("writeEvidence applies only the changed test files at the merge base", () => {
  it("adds a detached checkout of the merge base, applies the changed test files there, and runs each named test there", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
      git("diff", {
        stdout:
          "src/evidence/cluster.spec.ts\nsrc/evidence/cluster.ts\nsrc/evidence/status.test.ts\n",
      }),
      bash("npx vitest run cluster", { code: 1, stdout: "AssertionError\n" }),
    ]);
    await writeEvidence(
      runner,
      input(["npm test"], ["npx vitest run cluster"]),
    );
    expect(
      gitCalls(runner, "worktree").find((call) =>
        call.args.includes(BASE_CHECKOUT),
      )?.args,
    ).toEqual(["worktree", "add", "--detach", BASE_CHECKOUT, MERGE_BASE]);
    expect(gitCalls(runner, "checkout")[0]).toMatchObject({
      args: [
        "checkout",
        HEAD,
        "--",
        "src/evidence/cluster.spec.ts",
        "src/evidence/status.test.ts",
      ],
      options: { cwd: BASE_CHECKOUT },
    });
    const proofRun = callsTo(runner, "bash").find(
      (call) => call.args[1] === "exec 2>&1\nnpx vitest run cluster",
    );
    expect(proofRun?.options?.cwd).toBe(BASE_CHECKOUT);
  });
});

describe("writeEvidence reads and applies the test files the PR changes", () => {
  it("reads the paths the PR changes between the merge base and the head, to find its test files", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
      git("diff", { stdout: "src/evidence/cluster.spec.ts\n" }),
      bash("npx vitest run cluster", { code: 0, stdout: "ok\n" }),
    ]);
    await writeEvidence(
      runner,
      input(["npm test"], ["npx vitest run cluster"]),
    );
    expect(gitCalls(runner, "diff")[0]?.args).toEqual([
      "diff",
      "--name-only",
      "--diff-filter=AM",
      MERGE_BASE,
      HEAD,
    ]);
  });

  it("applies no file when no test file changed, so each named test runs unchanged at the merge base", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
      git("diff", { stdout: "src/evidence/cluster.ts\n" }),
      bash("npx vitest run cluster", { code: 0, stdout: "ok\n" }),
    ]);
    await writeEvidence(
      runner,
      input(["npm test"], ["npx vitest run cluster"]),
    );
    expect(gitCalls(runner, "checkout")).toEqual([]);
    expect(callsTo(runner, "bash").at(-1)?.options?.cwd).toBe(BASE_CHECKOUT);
  });

  it("removes the merge-base checkout, and runs no test, when a test file cannot be applied", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
      git("diff", { stdout: "src/evidence/cluster.spec.ts\n" }),
      git("checkout", { code: 1, stderr: "pathspec did not match" }),
    ]);
    await expect(
      writeEvidence(runner, input(["npm test"], ["npx vitest run cluster"])),
    ).rejects.toThrow(JudgeError);
    expect(callsTo(runner, "bash").map((call) => call.options?.cwd)).toEqual([
      HEAD_CHECKOUT,
    ]);
    expect(gitCalls(runner, "worktree").at(-1)?.args).toEqual([
      "worktree",
      "remove",
      "--force",
      BASE_CHECKOUT,
    ]);
    expect(postEvidenceStatus).not.toHaveBeenCalled();
  });
});

describe("writeEvidence hands each named test's verdict to the section", () => {
  it("passes each test's run and its verdict into the section, and returns them with the base", async () => {
    const runner = new FakeRunner([
      view(),
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
      git("diff", { stdout: "src/evidence/cluster.spec.ts\n" }),
      bash("npx vitest run fails", { code: 1, stdout: "AssertionError\n" }),
      bash("npx vitest run passes", { code: 0, stdout: "ok\n" }),
      bash("npx vitest run import", {
        code: 1,
        stdout: "Cannot find module './new.js'\n",
      }),
    ]);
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
      proof: VERDICT_PROOF,
    });
    expect(result.proof).toEqual(VERDICT_PROOF);
  });

  it("does no merge-base work and renders no proof when no test is named", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: "ok\n" }),
    ]);
    const result = await writeEvidence(runner, input(["npm test"]));
    expect(gitCalls(runner, "merge-base")).toEqual([]);
    expect(
      gitCalls(runner, "worktree").every((call) =>
        call.args.includes(HEAD_CHECKOUT),
      ),
    ).toBe(true);
    expect(result.proof).toBeUndefined();
    expect(vi.mocked(renderSection)).toHaveBeenCalledWith({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
  });
});
