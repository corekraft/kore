import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  activeReleaseRun,
  job,
  readPr,
  releaseContentProof,
  releaseProofOn,
} from "../judge/index.js";
import { contextOf, JUDGE_ENV, REPO } from "./judge-command-support.js";
import { releaseChecksCommand } from "./queue-release-checks.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  activeReleaseRun: vi.fn(),
  job: vi.fn(),
  readPr: vi.fn(),
  releaseContentProof: vi.fn(),
  releaseProofOn: vi.fn(),
}));

const HEAD = "5cf802fed";
const RUN = { status: "in_progress", url: "https://example.com/run/1" };
const PASS = {
  ok: true,
  paths: [".release-please-manifest.json", "CHANGELOG.md"],
} as const;

interface Options {
  readonly state?: string;
  readonly head?: string;
  readonly closeFails?: string;
  readonly reopenFails?: string;
  readonly headAfterReopen?: string;
  readonly stayClosed?: boolean;
}

function gitHub(options: Options = {}) {
  let state = options.state ?? "OPEN";
  let head = options.head ?? HEAD;
  const calls: string[] = [];
  const allArgs: string[] = [];
  const run = async (_command: string, args: readonly string[]) => {
    const verb = args.slice(0, 2).join(" ");
    calls.push(verb);
    allArgs.push(args.join(" "));
    const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
    const failed = (stderr: string) => ({ code: 1, stdout: "", stderr });
    switch (verb) {
      case "repo view":
        return ok(JSON.stringify({ nameWithOwner: REPO }));
      case "pr view":
        return ok(JSON.stringify({ state, headRefOid: head }));
      case "pr close":
        if (options.closeFails !== undefined) {
          return failed(options.closeFails);
        }
        state = "CLOSED";
        return ok();
      case "pr reopen":
        if (options.reopenFails !== undefined) {
          return failed(options.reopenFails);
        }
        if (!options.stayClosed) {
          state = "OPEN";
          head = options.headAfterReopen ?? head;
        }
        return ok();
      default:
        throw new Error(`unexpected gh ${verb}`);
    }
  };
  return { run, calls, allArgs };
}

async function invoke(
  options: Options = {},
  env: Record<string, string | undefined> = JUDGE_ENV,
) {
  const github = gitHub(options);
  const made = contextOf("42", {}, false, { env });
  made.run.mockImplementation(github.run);
  const code = await releaseChecksCommand.run(made.context);
  const stderr = made.stderr.mock.calls.map((call) => call[0]).join("");
  return { code, stderr, github };
}

const closedOrReopened = (calls: string[]) =>
  calls.some((call) => call === "pr close" || call === "pr reopen");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(releaseProofOn).mockResolvedValue(true);
  vi.mocked(releaseContentProof).mockResolvedValue(PASS);
  vi.mocked(activeReleaseRun).mockResolvedValue(undefined);
  vi.mocked(job).mockReturnValue({ result: "missing" });
  vi.mocked(readPr).mockResolvedValue({ headSha: HEAD } as unknown as Awaited<
    ReturnType<typeof readPr>
  >);
});

describe("harness queue release-checks refusals", () => {
  it("changes nothing while a release run on main is not complete", async () => {
    vi.mocked(activeReleaseRun).mockResolvedValue(RUN);

    const { code, stderr, github } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain(RUN.url);
    expect(closedOrReopened(github.calls)).toBe(false);
  });

  it("changes nothing while the judge-release-proof flag is off", async () => {
    vi.mocked(releaseProofOn).mockResolvedValue(false);

    const { code, stderr, github } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain("judge-release-proof");
    expect(closedOrReopened(github.calls)).toBe(false);
  });

  it("changes nothing when the release content proof fails", async () => {
    vi.mocked(releaseContentProof).mockResolvedValue({
      ok: false,
      rule: 7,
      reason: "the tag v0.51.0 does not exist",
    });

    const { code, stderr, github } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain("rule 7");
    expect(closedOrReopened(github.calls)).toBe(false);
  });

  it.each(["check", "scan", "integration"])(
    "changes nothing when a %s check already exists on the head",
    async (name) => {
      vi.mocked(job).mockImplementation((_view, checkName) =>
        checkName === name ? { result: "pass" } : { result: "missing" },
      );

      const { code, stderr, github } = await invoke();

      expect(code).toBe(1);
      expect(stderr).toContain(name);
      expect(closedOrReopened(github.calls)).toBe(false);
    },
  );

  it("refuses to run as GITHUB_TOKEN when no GH_TOKEN names an identity", async () => {
    const { code, stderr, github } = await invoke(
      {},
      { ...JUDGE_ENV, GITHUB_TOKEN: "workflow-token" },
    );

    expect(code).toBe(1);
    expect(stderr).toContain("GITHUB_TOKEN");
    expect(github.calls).toEqual([]);
  });

  it("refuses a pull request that is not open and changes nothing", async () => {
    const { code, github } = await invoke({ state: "MERGED" });

    expect(code).toBe(1);
    expect(closedOrReopened(github.calls)).toBe(false);
  });
});

describe("harness queue release-checks reopens", () => {
  it("closes and reopens an open pull request at its proven head, with no admin flag", async () => {
    const { code, github } = await invoke();

    expect(code).toBe(0);
    expect(github.calls).toEqual([
      "repo view",
      "pr view",
      "pr close",
      "pr reopen",
      "pr view",
    ]);
    expect(github.allArgs.some((args) => args.includes("--admin"))).toBe(false);
  });

  it("refuses when the head moved while the pull request was closed", async () => {
    const { code, stderr } = await invoke({ headAfterReopen: "9f8e7d6c5" });

    expect(code).toBe(1);
    expect(stderr).toContain(HEAD);
    expect(stderr).toContain("9f8e7d6c5");
  });

  it("refuses a reopen that leaves the pull request closed", async () => {
    const { code } = await invoke({ stayClosed: true });

    expect(code).toBe(1);
  });

  it("names gh pr reopen and the release workflow when the reopen fails", async () => {
    const { code, stderr } = await invoke({
      reopenFails: "the head branch moved",
    });

    expect(code).toBe(1);
    expect(stderr).toContain("gh pr reopen 42");
    expect(stderr).toContain("gh workflow run release.yaml --ref main");
  });

  it("stops without reopening when the close fails", async () => {
    const { code, stderr, github } = await invoke({
      closeFails: "GitHub said no",
    });

    expect(code).toBe(1);
    expect(stderr).toContain("was not closed");
    expect(github.calls).not.toContain("pr reopen");
  });
});
