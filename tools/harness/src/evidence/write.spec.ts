import { describe, expect, it } from "vitest";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import { BODY_LIMIT, writeEvidence, type EvidenceInput } from "./write.js";

const PR = 2192;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
const CHECKOUT = `${ROOT}/.kore/evidence/pr-2192-0123456789ab`;
const REPO = "corekraft/kore";
const BODY =
  "Summary of the change.\n\nRefs #2192\nSafety pattern: no-behaviour-change\n";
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

/** The body posted by one run over a body, which is what a rerun reads back. */
async function runOnce(body: string): Promise<string> {
  const runner = new FakeRunner([
    view(body),
    bash("npm test", { stdout: "ok\n" }),
  ]);
  await writeEvidence(runner, input(["npm test"]));
  const edit = callsTo(runner, "gh").find((call) => call.args[1] === "edit");
  return edit?.options?.input ?? "";
}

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

describe("writeEvidence writes one Evidence section into the body", () => {
  it("posts the body with the section, signed and ending in its Safety pattern line", async () => {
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
    const posted = edit?.options?.input ?? "";
    expect(posted.startsWith("sender: the main session (pr evidence)\n")).toBe(
      true,
    );
    expect(posted).toContain(`## Evidence\n\nHead: \`${HEAD}\``);
    expect(
      posted.endsWith("Refs #2192\nSafety pattern: no-behaviour-change\n"),
    ).toBe(true);
    expect(result).toEqual({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
  });

  it("replaces the section on a rerun, never duplicating it", async () => {
    const first = await runOnce(BODY);
    const second = await runOnce(first);
    expect(second.match(/^## Evidence$/gm)).toHaveLength(1);
  });

  it("keeps a failing command's evidence and reports its exit code", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm run lint", { stdout: "lint failed\n", code: 1 }),
    ]);
    const result = await writeEvidence(runner, input(["npm run lint"]));
    expect(result.runs).toEqual([
      { command: "npm run lint", code: 1, output: "lint failed\n" },
    ]);
    expect(callsTo(runner, "gh").some((call) => call.args[1] === "edit")).toBe(
      true,
    );
  });
});

describe("writeEvidence refuses before running or posting", () => {
  it("refuses a body with no Safety pattern line before any command runs", async () => {
    const runner = new FakeRunner([view("Summary only.\n")]);
    await expect(writeEvidence(runner, input(["npm test"]))).rejects.toThrow(
      /no Safety pattern line/,
    );
    expect(callsTo(runner, "bash")).toEqual([]);
    expect(callsTo(runner, "gh").some((call) => call.args[1] === "edit")).toBe(
      false,
    );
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
  it("posts nothing when the secret scan finds a secret, and names the line not the secret", async () => {
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: `token ${RAW}\n` }),
      {
        match: (command) => command === "trufflehog",
        result: {
          code: 183,
          stdout: `${JSON.stringify({ DetectorName: "Github", Raw: RAW })}\n`,
        },
      },
    ]);
    const failure = await writeEvidence(runner, input(["npm test"])).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as Error).message).toContain("(Github) at line");
    expect((failure as Error).message).not.toContain(RAW);
    expect(callsTo(runner, "gh").some((call) => call.args[1] === "edit")).toBe(
      false,
    );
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
    expect(callsTo(runner, "gh").some((call) => call.args[1] === "edit")).toBe(
      false,
    );
  });

  it("posts nothing when the body would pass GitHub's limit", async () => {
    const wide = `${"x".repeat(300)}`;
    const long = Array.from({ length: 61 }, () => wide).join("\n");
    const runner = new FakeRunner([
      view(),
      bash("npm test", { stdout: long }),
      bash("npm run lint", { stdout: long }),
    ]);
    await expect(
      writeEvidence(runner, input(["npm test", "npm run lint"])),
    ).rejects.toThrow(`over GitHub's ${BODY_LIMIT}-character limit`);
    expect(callsTo(runner, "gh").some((call) => call.args[1] === "edit")).toBe(
      false,
    );
  });
});
