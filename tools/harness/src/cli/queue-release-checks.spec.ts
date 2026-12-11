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
const RUN = { status: "in_progress", url: "https://example.com/run/1" };

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });

function gitHub(state = "OPEN", view?: string) {
  const calls: string[] = [];
  const run = async (_command: string, args: readonly string[]) => {
    calls.push(args.join(" "));
    const verb = args.slice(0, 2).join(" ");
    if (verb === "pr view") {
      return ok(view ?? JSON.stringify({ state, headRefOid: HEAD }));
    }
    throw new Error(`unexpected gh ${verb}`);
  };
  return { run, calls };
}

async function invoke(
  state = "OPEN",
  env: Record<string, string | undefined> = JUDGE_ENV,
  view?: string,
) {
  const github = gitHub(state, view);
  const made = contextOf("42", {}, false, { env });
  made.run.mockImplementation(github.run);
  const code = await releaseChecksCommand.run(made.context);
  const stderr = made.stderr.mock.calls.map((call) => call[0]).join("");
  return { code, stderr, calls: github.calls };
}

const changed = (calls: string[]) =>
  calls.some((call) => /^pr (close|reopen)/.test(call));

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
    const { code, stderr, calls } = await invoke("OPEN", {
      ...JUDGE_ENV,
      GITHUB_TOKEN: "workflow-token",
    });

    expect(code).toBe(1);
    expect(stderr).toContain("GITHUB_TOKEN");
    expect(calls).toEqual([]);
  });

  it("refuses a pull request that is not open and changes nothing", async () => {
    const { code, calls } = await invoke("MERGED");

    expect(code).toBe(1);
    expect(changed(calls)).toBe(false);
  });

  it("names the close and reopen as not built and changes nothing when every refusal passes", async () => {
    const { code, stderr, calls } = await invoke();

    expect(code).toBe(1);
    expect(stderr).toContain("not built yet");
    expect(changed(calls)).toBe(false);
  });
});

describe("harness queue release-checks reads of the pull request", () => {
  it.each([
    ["an empty list", "[]"],
    ["null", "null"],
    ["an object with no head", JSON.stringify({ state: "OPEN" })],
  ])(
    "refuses gh pr view output that is %s, names it unreadable, and runs nothing else",
    async (_label, view) => {
      const { code, stderr, calls } = await invoke("OPEN", JUDGE_ENV, view);

      expect(code).toBe(1);
      expect(stderr).toContain(
        "gh pr view returned unreadable output for PR #42",
      );
      expect(calls).toEqual([expect.stringMatching(/^pr view 42 /)]);
      expect(releaseContentProof).not.toHaveBeenCalled();
      expect(readPr).not.toHaveBeenCalled();
      expect(activeReleaseRun).not.toHaveBeenCalled();
      expect(changed(calls)).toBe(false);
    },
  );
});
