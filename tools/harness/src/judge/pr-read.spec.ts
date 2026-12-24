import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import type { Api } from "./manifest-source.js";
import { parsePrView, type PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { localApi } from "./local-api.js";
import { readPrDiff } from "./pr-diff.js";
import { fakeDeps } from "./precheck-support.js";
import { closingOf } from "./none-evidence.js";
import { apiFor, gh, readDiff, readPr, run } from "./pr-read.js";

vi.mock("./checks.js");
vi.mock("./local-api.js");
vi.mock("./pr-diff.js");
vi.mock("./none-evidence.js", () => ({ closingOf: vi.fn() }));
vi.mock("../marker-author/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../marker-author/index.js")>()),
  markerAuthorsOn: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const FIX =
  "Check `gh auth status` and the PR number, then rerun `harness judge precheck <pr>`.";
const VIEW: PrView = {
  baseSha: "base0000",
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: "head1111",
  rollup: [],
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});

beforeEach(() => {
  vi.resetAllMocks();
  runner.run.mockResolvedValue({ stdout: "out", stderr: "", code: 0 });
});

describe("run reads one gh answer for a PR", () => {
  it("returns gh's output", async () => {
    expect(await run(context(), ROOT, ["pr", "view", "42"], 42)).toBe("out");
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["pr", "view", "42"],
      { cwd: ROOT },
    );
  });

  it("fails naming the gh step, its reason and the fix", async () => {
    runner.run.mockResolvedValue({ stdout: "", stderr: "nope\n", code: 1 });
    await expect(
      run(context(), ROOT, ["pr", "view", "42"], 42),
    ).rejects.toThrow(
      new JudgeError(`gh pr view failed for PR #42: nope. ${FIX}`),
    );
  });
});

describe("gh names the repository on every call", () => {
  it("appends --repo to the arguments", async () => {
    await gh(context(), ROOT, REPO, ["pr", "view", "42"], 42);
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["pr", "view", "42", "--repo", REPO],
      { cwd: ROOT },
    );
  });
});

describe("readPr reads a PR's view through gh", () => {
  it("asks for the fields the precheck reads, for the named repository, and returns the parsed view", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);

    vi.mocked(closingOf).mockReturnValue({
      title: "fix: stop the gate",
      closes: [{ number: 3431, owner: "corekraft", name: "kore" }],
    });

    runner.run
      .mockResolvedValueOnce({ stdout: "out", stderr: "", code: 0 })
      .mockResolvedValueOnce({ stdout: "[[]]", stderr: "", code: 0 });

    expect(await readPr(context(), ROOT, REPO, 42)).toEqual({
      ...VIEW,
      comments: [],
      title: "fix: stop the gate",
      closes: [{ number: 3431, owner: "corekraft", name: "kore" }],
    });
    expect(closingOf).toHaveBeenCalledExactlyOnceWith("out");
    expect(runner.run).toHaveBeenNthCalledWith(
      1,
      "gh",
      [
        "pr",
        "view",
        "42",
        "--json",
        "baseRefName,baseRefOid,body,closingIssuesReferences,commits,headRefOid,statusCheckRollup,title",
        "--repo",
        REPO,
      ],
      { cwd: ROOT },
    );
    expect(parsePrView).toHaveBeenCalledWith("out");
  });

  it("fails naming the PR when gh's output cannot be read", async () => {
    vi.mocked(parsePrView).mockReturnValue(undefined);
    await expect(readPr(context(), ROOT, REPO, 42)).rejects.toThrow(
      `gh returned unreadable output for PR #42. ${FIX}`,
    );
  });

  it("names the rerun its caller gives when gh fails, not the precheck", async () => {
    const SEND_BACK_RERUN =
      "harness judge send-back 42 --repo corekraft/undercurrent";
    runner.run.mockResolvedValue({ stdout: "", stderr: "nope\n", code: 1 });
    await expect(
      readPr(context(), ROOT, REPO, 42, SEND_BACK_RERUN),
    ).rejects.toThrow(
      new JudgeError(
        `gh pr view failed for PR #42: nope. Check \`gh auth status\` and the PR number, then rerun \`${SEND_BACK_RERUN}\`.`,
      ),
    );
  });

  it("names the rerun its caller gives when gh's output cannot be read", async () => {
    const SEND_BACK_RERUN =
      "harness judge send-back 42 --repo corekraft/undercurrent";
    vi.mocked(parsePrView).mockReturnValue(undefined);
    await expect(
      readPr(context(), ROOT, REPO, 42, SEND_BACK_RERUN),
    ).rejects.toThrow(
      new JudgeError(
        `gh returned unreadable output for PR #42. Check \`gh auth status\` and the PR number, then rerun \`${SEND_BACK_RERUN}\`.`,
      ),
    );
  });
});

describe("readPr reads a PR's comments from REST", () => {
  const REST_APP_COMMENT = {
    body: "principles-review: No violations.",
    created_at: "2026-11-14T11:00:00Z",
    user: { login: "kore-reviewer[bot]", type: "Bot" },
    performed_via_github_app: { slug: "kore-reviewer" },
  };
  const COMMENTS_PATH = "repos/corekraft/kore/issues/42/comments";

  it("keeps each author's account type and App slug with its login", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    runner.run
      .mockResolvedValueOnce({ stdout: "out", stderr: "", code: 0 })
      .mockResolvedValueOnce({
        stdout: JSON.stringify([[REST_APP_COMMENT]]),
        stderr: "",
        code: 0,
      });

    expect(await readPr(context(), ROOT, REPO, 42)).toMatchObject({
      comments: [
        {
          author: "kore-reviewer[bot]",
          type: "Bot",
          appSlug: "kore-reviewer",
        },
      ],
    });
    expect(runner.run).toHaveBeenNthCalledWith(
      2,
      "gh",
      ["api", COMMENTS_PATH, "--paginate", "--slurp"],
      { cwd: ROOT },
    );
  });

  it("fails naming the PR when the REST comments cannot be read", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    runner.run
      .mockResolvedValueOnce({ stdout: "out", stderr: "", code: 0 })
      .mockResolvedValueOnce({ stdout: "not json", stderr: "", code: 0 });
    await expect(readPr(context(), ROOT, REPO, 42)).rejects.toThrow(
      `gh returned unreadable comments for PR #42. ${FIX}`,
    );
  });

  it("fails naming the REST path when gh cannot list the comments", async () => {
    vi.mocked(parsePrView).mockReturnValue(VIEW);
    runner.run
      .mockResolvedValueOnce({ stdout: "out", stderr: "", code: 0 })
      .mockResolvedValueOnce({ stdout: "", stderr: "nope\n", code: 1 });
    await expect(readPr(context(), ROOT, REPO, 42)).rejects.toThrow(
      new JudgeError(`gh api ${COMMENTS_PATH} failed for PR #42: nope. ${FIX}`),
    );
  });
});

describe("readDiff reads a PR's diff with the PR's own commits", () => {
  it("hands the diff reader the runner, the repository and both commits, so a diff gh refuses as too large is read from local git", async () => {
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: true });

    expect(await readDiff(context(), ROOT, REPO, 42, VIEW)).toEqual({
      text: "DIFF",
      local: true,
    });
    expect(readPrDiff).toHaveBeenCalledExactlyOnceWith(runner, {
      root: ROOT,
      repo: REPO,
      pr: 42,
      fix: FIX,
      commits: { base: "base0000", head: "head1111" },
    });
  });
});

describe("apiFor chooses where a PR's file reads go", () => {
  it("runs each call through gh when the diff came from gh", async () => {
    const api = apiFor(context(), ROOT, REPO, 42, false);

    expect(await api(["api", "repos/x"])).toBe("out");
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["api", "repos/x"],
      {
        cwd: ROOT,
      },
    );
    expect(localApi).not.toHaveBeenCalled();
  });

  it("reads files and compares from local git, with gh as the fallback for any other call, when the diff came from local git", async () => {
    const local = vi.fn<Api>().mockResolvedValue("local text");
    vi.mocked(localApi).mockReturnValue(local);

    const api = apiFor(context(), ROOT, REPO, 42, true);

    expect(api).toBe(local);
    expect(localApi).toHaveBeenCalledExactlyOnceWith(
      runner,
      ROOT,
      REPO,
      context().deps.env,
      expect.any(Function),
    );
    const fallback = vi.mocked(localApi).mock.calls[0]?.[4];
    expect(await fallback?.(["pr", "view", "42"])).toBe("out");
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["pr", "view", "42"],
      {
        cwd: ROOT,
      },
    );
  });
});

describe("apiFor reads a file at one commit once per run", () => {
  const RAW_HEADER = ["-H", "Accept: application/vnd.github.raw"];
  const readOf = (ref: string) => [
    "api",
    ...RAW_HEADER,
    `repos/corekraft/kore/contents/tools/harness/src/a.ts?ref=${ref}`,
  ];

  it("answers a repeat read of a file at one commit from the first read, across each API the run makes", async () => {
    const shared = context();
    const first = apiFor(shared, ROOT, REPO, 42, false);
    const second = apiFor(shared, ROOT, REPO, 42, false);

    expect(await first(readOf("abc1234"))).toBe("out");
    expect(await second(readOf("abc1234"))).toBe("out");
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      readOf("abc1234"),
      {
        cwd: ROOT,
      },
    );
  });

  it("reads the file again at another commit", async () => {
    const shared = context();
    const api = apiFor(shared, ROOT, REPO, 42, false);

    await api(readOf("abc1234"));
    await api(readOf("def5678"));
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it("does not share a read with another run", async () => {
    await apiFor(context(), ROOT, REPO, 42, false)(readOf("abc1234"));
    await apiFor(context(), ROOT, REPO, 42, false)(readOf("abc1234"));
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it("does not answer a repeat call that is not a file read at one commit from the first", async () => {
    const shared = context();
    const api = apiFor(shared, ROOT, REPO, 42, false);

    await api(["pr", "view", "42"]);
    await api(["pr", "view", "42"]);
    expect(runner.run).toHaveBeenCalledTimes(2);
  });
});
