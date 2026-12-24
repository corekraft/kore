import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  reviewerBrief,
  ReviewRun,
  type PrView,
  type ReviewPorts,
} from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import type { Sender } from "../sender/index.js";
import type { Terminals } from "../terminal/index.js";
import {
  briefArgs,
  terminalsFor,
  type SessionRegistry,
} from "../session/index.js";
import { reviewDeltaOn } from "./review-delta-flag.js";
import { openJudgeLedger, repoOf } from "./judge-shared.js";
import { ghReviewIo } from "./review-gh.js";
import { reviewCommands } from "./review-commands.js";
import { sessionReviewPorts } from "./review-run-io.js";

const openRegistry = vi.hoisted(() =>
  vi.fn<(deps: unknown) => Promise<SessionRegistry>>(),
);

vi.mock("./judge-shared.js", () => ({
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<Ledger>>(),
}));
vi.mock("./review-delta-flag.js", () => ({
  reviewDeltaOn: vi.fn<(context: CommandContext) => Promise<boolean>>(),
}));
vi.mock("../session/index.js", () => ({
  briefArgs:
    vi.fn<
      (
        fs: unknown,
        root: string,
        name: string,
        brief: string,
      ) => Promise<string[]>
    >(),
  terminalsFor: vi.fn<(deps: unknown) => Terminals>(),
  endOnHc: vi.fn<(...args: unknown[]) => Promise<undefined>>(),
  SessionRegistry: { open: openRegistry },
}));

const KORE = "corekraft/kore";
const APP = "corekraft/undercurrent";
const HEAD = "abcdef1234567890";
const ROOT = "/repo";
const NOW = "2026-12-06T10:00:00.000Z";
const SENDER: Sender = { command: "review run" };
const ok = (stdout: string) => Promise.resolve({ stdout, stderr: "", code: 0 });

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let record: ReturnType<typeof vi.fn<Ledger["record"]>>;
let context: CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>(() => ok(""));
  record = vi.fn<Ledger["record"]>();
  record.mockResolvedValue({ ok: true } as never);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
  vi.mocked(repoOf).mockResolvedValue(APP);
  vi.mocked(reviewDeltaOn).mockResolvedValue(true);
  vi.mocked(briefArgs).mockResolvedValue(["--brief", "BRIEF"]);
  vi.mocked(terminalsFor).mockReturnValue({} as Terminals);
  openRegistry.mockResolvedValue({} as SessionRegistry);
  context = {
    deps: {
      root: () => Promise.resolve(ROOT),
      runner: { run },
      clock: { now: () => new Date(NOW) },
      stderr: vi.fn(),
      env: {},
    },
  } as unknown as CommandContext;
});

describe("the reviewer brief of an app pull request names that repository", () => {
  it("reads the diff of the named repository and its AGENTS.md at the head", () => {
    const brief = reviewerBrief(5, HEAD, undefined, APP);
    expect(brief).toContain(`\`gh pr diff 5 --repo ${APP}\``);
    expect(brief).toContain(
      `gh api repos/${APP}/contents/AGENTS.md?ref=${HEAD}`,
    );
  });

  it("names no kore rules file for an app repository", () => {
    const brief = reviewerBrief(5, HEAD, undefined, APP);
    expect(brief).not.toContain("as your definition says");
    expect(brief).not.toContain("kore");
  });

  it("keeps the platform brief when no repository is named", () => {
    const brief = reviewerBrief(5, HEAD);
    expect(brief).toContain("`gh pr diff 5`");
    expect(brief).toContain("against AGENTS.md as your definition says");
    expect(brief).not.toContain("--repo");
  });
});

describe("a review run of an app pull request briefs the head gh returned", () => {
  it("briefs the reviewer with the head of the view and the named repository", async () => {
    const spawn = vi.fn<(name: string, brief: string) => Promise<void>>();
    spawn.mockResolvedValue(undefined);
    const ports = {
      view: vi.fn().mockResolvedValue({
        headSha: HEAD,
        comments: [],
      } as unknown as PrView),
      deltaOn: vi.fn().mockResolvedValue(false),
      reviewers: vi.fn().mockResolvedValue(undefined),
      comment: vi.fn().mockResolvedValue("https://example.com/pr/5#c"),
      spawn,
      wait: vi.fn().mockResolvedValue({ outcome: "done" }),
      read: vi.fn().mockResolvedValue("VERDICT: none\nEND VERDICT\n"),
      close: vi.fn().mockResolvedValue(undefined),
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReviewPorts;
    await new ReviewRun(ports, 3, APP).run(5, SENDER);
    const brief = spawn.mock.calls[0]?.[1] ?? "";
    expect(brief).toContain(
      `gh api repos/${APP}/contents/AGENTS.md?ref=${HEAD}`,
    );
    expect(brief).toContain(`gh pr diff 5 --repo ${APP}`);
  });
});

describe("the review ports of an app pull request write no review.run event", () => {
  it("records nothing to the ledger for a run in app mode", async () => {
    const ports = await sessionReviewPorts(context, "app");
    await ports.record(5, "posted:abc1234d", 0);
    expect(record).not.toHaveBeenCalled();
  });

  it("starts with a full review in app mode, since the delta reads the kore checkout", async () => {
    const ports = await sessionReviewPorts(context, "app");
    expect(await ports.deltaOn()).toBe(false);
    expect(reviewDeltaOn).not.toHaveBeenCalled();
  });

  it("still records its review.run event for a platform run", async () => {
    vi.mocked(repoOf).mockResolvedValue(KORE);
    const ports = await sessionReviewPorts(context, "platform");
    await ports.record(5, "posted:abc1234d", 0);
    expect(record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        kind: "review.run",
        number: 5,
        label: "posted:abc1234d",
      }),
    );
  });
});

describe("the GitHub io of an app pull request comments on that repository", () => {
  it("posts the verdict with --repo of the named repository", async () => {
    run.mockImplementation(() =>
      ok("https://github.com/corekraft/undercurrent/pull/5#c\n"),
    );
    const io = await ghReviewIo(context, "app");
    await io.comment(5, "principles-review: No violations.");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      [
        "pr",
        "comment",
        "5",
        "--repo",
        APP,
        "--body",
        "principles-review: No violations.",
      ],
      { cwd: ROOT },
    );
  });

  it("writes no ledger event when recording a verdict for an app repository", async () => {
    const io = await ghReviewIo(context, "app");
    await io.record(5, "abc1234d", 0, []);
    expect(openJudgeLedger).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe("review run's help lists the repository flag with one example", () => {
  const runCommand = reviewCommands["run"];

  it("declares --repo as a string beside the branch, worktree and pattern flags", () => {
    expect(runCommand?.options).toEqual({
      branch: "string",
      worktree: "string",
      pattern: "string",
      repo: "string",
    });
  });

  it("names the flag and shows an app repository in an example", () => {
    const help = runCommand?.help;
    expect(help?.flags["repo"]).toMatch(/owner\/name/);
    expect(
      help?.examples.some((example) =>
        example.command.includes(`--repo ${APP}`),
      ),
    ).toBe(true);
  });
});

describe("review run's pattern help says staged-release is accepted only while its flag is on", () => {
  const runCommand = reviewCommands["run"];

  it("names the judge-staged-release flag and refuses staged-release while it is off", () => {
    expect(runCommand?.help?.flags["pattern"]).toContain(
      "staged-release is accepted only while the judge-staged-release flag is on in the local overlay, and refused while it is off.",
    );
  });
});
