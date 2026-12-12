import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeReleaseRun,
  apiFor,
  job,
  readPr,
  releaseContentProof,
  releaseProofOn,
} from "../judge/index.js";
import { contextOf, JUDGE_ENV, REPO } from "./judge-command-support.js";
import { failed, prNumber } from "./judge-shared.js";
import { repoName } from "./queue-gh.js";
import { releaseChecksCommand } from "./queue-release-checks.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  activeReleaseRun: vi.fn(),
  apiFor: vi.fn(),
  job: vi.fn(),
  readPr: vi.fn(),
  releaseContentProof: vi.fn(),
  releaseProofOn: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
}));
vi.mock("./queue-gh.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue-gh.js")>()),
  repoName: vi.fn(),
}));

const HEAD = "5cf802fed";
const MOVED = "9a1b2c3d4";
const RUN = { status: "in_progress", url: "https://example.com/run/1" };

interface Reply {
  readonly code: number;
  readonly stderr: string;
}

interface Scenario {
  readonly views?: readonly string[];
  readonly close?: Reply;
  readonly reopen?: Reply;
  readonly env?: Record<string, string | undefined>;
}

const GOOD: Reply = { code: 0, stderr: "" };
const refused = (stderr: string): Reply => ({ code: 1, stderr });

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });

function view(state: string, headRefOid = HEAD): string {
  return JSON.stringify({ state, headRefOid });
}

function gitHub({
  views = [view("OPEN")],
  close = GOOD,
  reopen = GOOD,
}: Scenario) {
  const calls: string[] = [];
  let reads = 0;
  const run = async (_command: string, args: readonly string[]) => {
    calls.push(args.join(" "));
    const verb = args.slice(0, 2).join(" ");
    if (verb === "pr view") {
      const next = views[Math.min(reads, views.length - 1)];
      reads += 1;
      return ok(next);
    }
    if (verb === "pr close") {
      return { ...close, stdout: "" };
    }
    if (verb === "pr reopen") {
      return { ...reopen, stdout: "" };
    }
    throw new Error(`unexpected gh ${verb}`);
  };
  return { run, calls };
}

async function invoke(scenario: Scenario = {}) {
  const github = gitHub(scenario);
  const made = contextOf("42", {}, false, {
    env: scenario.env ?? JUDGE_ENV,
  });
  made.run.mockImplementation(github.run);
  const code = await releaseChecksCommand.run(made.context);
  const stderr = made.stderr.mock.calls.map((call) => call[0]).join("");
  const stdout = made.stdout.mock.calls.map((call) => call[0]).join("");
  return { code, stderr, stdout, calls: github.calls };
}

const changed = (calls: string[]) =>
  calls.some((call) => /^pr (close|reopen)/.test(call));

const closeAndReopen = (calls: string[]) =>
  calls.filter((call) => /^pr (close|reopen)/.test(call));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(releaseProofOn).mockResolvedValue(true);
  vi.mocked(releaseContentProof).mockResolvedValue({ ok: true, paths: [] });
  vi.mocked(activeReleaseRun).mockResolvedValue(undefined);
  vi.mocked(job).mockReturnValue({ result: "missing" });
  vi.mocked(readPr).mockResolvedValue({ headSha: HEAD } as never);
  vi.mocked(apiFor).mockReturnValue(async () => "");
  vi.mocked(repoName).mockResolvedValue(REPO);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(failed).mockImplementation((context, error) => {
    context.deps.stderr(`${String(error)}\n`);
    return 1;
  });
});

describe("harness queue release-checks refusals", () => {
  it("changes nothing while a release run on main is not complete", async () => {
    vi.mocked(activeReleaseRun).mockResolvedValue(RUN);

    const { code, stderr, calls } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain(RUN.url);
    expect(changed(calls)).toBe(false);
  });

  it("changes nothing while the judge-release-proof flag is off", async () => {
    vi.mocked(releaseProofOn).mockResolvedValue(false);

    const { code, stderr, calls } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain("judge-release-proof");
    expect(changed(calls)).toBe(false);
  });

  it("changes nothing when the release content proof fails", async () => {
    vi.mocked(releaseContentProof).mockResolvedValue({
      ok: false,
      rule: 7,
      reason: "the tag v0.51.0 does not exist",
    });

    const { code, stderr, calls } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain("rule 7");
    expect(changed(calls)).toBe(false);
  });

  it.each(["check", "scan", "integration"])(
    "changes nothing when a %s check already exists on the head",
    async (name) => {
      vi.mocked(job).mockImplementation((_view, checkName) =>
        checkName === name ? { result: "pass" } : { result: "missing" },
      );

      const { code, stderr, calls } = await invoke();

      expect(code).toBe(1);
      expect(stderr).toContain(name);
      expect(changed(calls)).toBe(false);
    },
  );

  it("refuses to run as GITHUB_TOKEN when no GH_TOKEN names an identity", async () => {
    const { code, stderr, calls } = await invoke({
      env: { ...JUDGE_ENV, GITHUB_TOKEN: "workflow-token" },
    });

    expect(code).toBe(1);
    expect(stderr).toContain("GITHUB_TOKEN");
    expect(calls).toEqual([]);
  });

  it("refuses a pull request that is not open and changes nothing", async () => {
    const { code, calls } = await invoke({ views: [view("MERGED")] });

    expect(code).toBe(1);
    expect(changed(calls)).toBe(false);
  });
});

describe("harness queue release-checks listing", () => {
  it("summarises the command as one that closes and reopens a release pull request", () => {
    expect(releaseChecksCommand.summary).toContain("closes and reopens");
  });
});

describe("harness queue release-checks close and reopen", () => {
  it("closes then reopens a release pull request whose head is proven, then reads it again", async () => {
    const { code, stdout, calls } = await invoke({
      views: [view("OPEN"), view("OPEN")],
    });

    expect(code).toBe(0);
    expect(closeAndReopen(calls)).toEqual([
      expect.stringMatching(/^pr close 42 /),
      expect.stringMatching(/^pr reopen 42 /),
    ]);
    expect(stdout).toContain(HEAD);
  });

  it("refuses a head that moved while the pull request was closed, and names both heads", async () => {
    const { code, stderr } = await invoke({
      views: [view("OPEN"), view("OPEN", MOVED)],
    });

    expect(code).toBe(1);
    expect(stderr).toContain("moved");
    expect(stderr).toContain(HEAD);
    expect(stderr).toContain(MOVED);
  });

  it("names the reopen command when the close succeeds and the reopen fails", async () => {
    const { code, stderr, calls } = await invoke({
      reopen: refused("the branch was deleted"),
    });

    expect(code).toBe(1);
    expect(stderr).toContain("the branch was deleted");
    expect(stderr).toContain("gh pr reopen 42");
    expect(stderr).toContain("gh workflow run release.yaml --ref main");
    expect(closeAndReopen(calls)).toEqual([
      expect.stringMatching(/^pr close 42 /),
      expect.stringMatching(/^pr reopen 42 /),
    ]);
  });

  it("refuses a failed close and does not reopen", async () => {
    const { code, stderr, calls } = await invoke({
      close: refused("rate limit exceeded"),
    });

    expect(code).toBe(1);
    expect(stderr).toContain("gh pr close failed");
    expect(stderr).toContain("rate limit exceeded");
    expect(closeAndReopen(calls)).toEqual([
      expect.stringMatching(/^pr close 42 /),
    ]);
  });

  it("names the reopen command when the pull request is not open after the reopen", async () => {
    const { code, stderr } = await invoke({
      views: [view("OPEN"), view("CLOSED")],
    });

    expect(code).toBe(1);
    expect(stderr).toContain("gh pr reopen 42");
  });

  it("names the reopen command when the read after the reopen fails", async () => {
    const { code, stderr } = await invoke({ views: [view("OPEN"), "[]"] });

    expect(code).toBe(1);
    expect(stderr).toContain("gh pr reopen 42");
  });
});

describe("harness queue release-checks reads of the pull request", () => {
  it("refuses gh pr view output that is not a pull request, names it unreadable, and runs nothing else", async () => {
    const { code, stderr, calls } = await invoke({ views: ["[]"] });

    expect(code).toBe(1);
    expect(stderr).toContain(
      "gh pr view returned unreadable output for PR #42",
    );
    expect(calls).toEqual([expect.stringMatching(/^pr view 42 /)]);
    expect(releaseContentProof).not.toHaveBeenCalled();
    expect(readPr).not.toHaveBeenCalled();
    expect(activeReleaseRun).not.toHaveBeenCalled();
  });
});
