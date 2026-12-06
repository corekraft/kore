import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { reviewCommands } from "./review-commands.js";

vi.mock("./judge-shared.js", async (original) => ({
  ...(await original<typeof import("./judge-shared.js")>()),
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<Ledger>>(),
}));

const APP = "corekraft/undercurrent";
const KORE = "corekraft/kore";
const KORE_ORIGIN = `https://github.com/${KORE}.git`;
const ROOT = "/repo";
const BUNDLE = "file:///repo/skills/bin/harness.mjs";
const HEAD = "abcdef1";
const URL = "https://github.com/corekraft/undercurrent/pull/5#issuecomment-7";
const NOW = "2026-12-06T10:00:00.000Z";
const ok = (stdout: string) => Promise.resolve({ stdout, stderr: "", code: 0 });

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let record: ReturnType<typeof vi.fn<Ledger["record"]>>;

function answer(program: string, args: readonly string[]) {
  if (program === "git" && args[0] === "rev-parse") {
    return ok(`${ROOT}/.git\n`);
  }
  if (program === "git" && args[0] === "remote") {
    return ok(`${KORE_ORIGIN}\n`);
  }
  if (program === "gh" && args[1] === "view") {
    return ok(
      JSON.stringify({
        headRefOid: HEAD,
        baseRefOid: "1234567",
        body: "",
        comments: [],
        commits: [],
        statusCheckRollup: [],
      }),
    );
  }
  if (program === "gh" && args[1] === "comment") {
    return ok(`${URL}\n`);
  }
  return Promise.resolve({
    stdout: "",
    stderr: `unexpected call: ${program} ${args.join(" ")}`,
    code: 1,
  });
}

function contextWith(options: Record<string, string | boolean>) {
  const stdout = vi.fn<(text: string) => void>();
  const context = {
    operand: "5",
    json: options["json"] === true,
    options,
    deps: {
      root: () => Promise.resolve(ROOT),
      runner: { run },
      bundleUrl: BUNDLE,
      stdin: () => Promise.resolve(""),
      stdout,
      stderr: vi.fn<(text: string) => void>(),
      env: {},
      clock: { now: () => new Date(NOW) },
    },
  } as unknown as CommandContext;
  return { context, stdout };
}

function commentCalls() {
  return run.mock.calls.filter(([p, a]) => p === "gh" && a[1] === "comment");
}

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>((program, args) => answer(program, args));
  record = vi.fn<Ledger["record"]>();
  record.mockResolvedValue({ ok: true } as never);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
});

describe("harness review post --repo posts to an app pull request's own repository", () => {
  it("comments the clean verdict on the named repository's PR with the head its view reported", async () => {
    const { context } = contextWith({ repo: APP, none: true });
    expect(await reviewCommands["post"]?.run(context)).toBe(0);
    expect(commentCalls()).toHaveLength(1);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "pr",
        "comment",
        "5",
        "--repo",
        APP,
        "--body",
        expect.stringContaining(
          `principles-review: No violations. (head ${HEAD})`,
        ),
      ],
      { cwd: ROOT },
    );
  });

  it("prints the verdict, then one head line naming the head and the repository", async () => {
    const { context, stdout } = contextWith({ repo: APP, none: true });
    await reviewCommands["post"]?.run(context);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `PR #5: posted principles-review: No violations. (head ${HEAD}) at ${URL}\nhead ${HEAD} of ${APP}\n`,
    );
  });

  it("writes no ledger event for an app repository", async () => {
    const { context } = contextWith({ repo: APP, none: true });
    await reviewCommands["post"]?.run(context);
    expect(openJudgeLedger).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("prints the dry-run comment, then the head line, and posts nothing", async () => {
    const { context, stdout } = contextWith({
      repo: APP,
      none: true,
      "dry-run": true,
    });
    expect(await reviewCommands["post"]?.run(context)).toBe(0);
    expect(commentCalls()).toHaveLength(0);
    const [text] = stdout.mock.calls[0] ?? [""];
    expect(text).toContain(`principles-review: No violations. (head ${HEAD})`);
    expect(text.endsWith(`(head ${HEAD})\nhead ${HEAD} of ${APP}\n`)).toBe(
      true,
    );
  });

  it("keeps --json as one JSON object, with no head line after it", async () => {
    const { context, stdout } = contextWith({
      repo: APP,
      none: true,
      json: true,
    });
    await reviewCommands["post"]?.run(context);
    const [text] = stdout.mock.calls[0] ?? [""];
    expect(JSON.parse(text)).toMatchObject({
      pr: 5,
      head: HEAD,
      posted: true,
    });
    expect(text).not.toContain("head abcdef1 of");
  });
});

describe("harness review post without --repo is unchanged", () => {
  it("comments on the kore origin, prints no head line, and records the review.run event", async () => {
    const { context, stdout } = contextWith({ none: true });
    expect(await reviewCommands["post"]?.run(context)).toBe(0);
    expect(commentCalls()).toHaveLength(1);
    expect(run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["--repo", KORE]),
      { cwd: ROOT },
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `PR #5: posted principles-review: No violations. (head ${HEAD}) at ${URL}\n`,
    );
    expect(record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        kind: "review.run",
        number: 5,
        label: `posted:${HEAD}`,
      }),
    );
  });

  it("treats --repo naming the kore origin as a platform post, recorded as before, with the head line", async () => {
    const { context, stdout } = contextWith({ repo: KORE, none: true });
    expect(await reviewCommands["post"]?.run(context)).toBe(0);
    expect(record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "review.run", label: `posted:${HEAD}` }),
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `PR #5: posted principles-review: No violations. (head ${HEAD}) at ${URL}\nhead ${HEAD} of ${KORE}\n`,
    );
  });
});

describe("harness review post help lists the --repo flag", () => {
  it("declares the flag as a string option and describes it in the help", () => {
    const post = reviewCommands["post"];
    expect(post?.options).toHaveProperty("repo", "string");
    expect(post?.help.flags).toHaveProperty("repo");
    expect(post?.help.flags["repo"]).toContain("owner/name");
  });
});
