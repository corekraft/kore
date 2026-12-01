import { describe, expect, it, vi } from "vitest";
import type { Links, RunResult } from "../runtime/index.js";
import { FakeTerminals, type Terminals } from "../terminal/index.js";
import { fakeRunner, ok } from "./fake-runner-support.js";
import { classifyWorktrees } from "./close-worktree.js";
import type { WorktreeEntry } from "./worktree-list.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));
vi.mock("./close-worktree-ignored.js", () => ({ ignoredStop: vi.fn() }));

const GH = [
  "pr",
  "list",
  "--head",
  "feat/x",
  "--state",
  "merged",
  "--json",
  "number,headRefOid",
];
const REV = ["rev-parse", "HEAD"];
const STATUS = ["status", "--porcelain", "--ignored"];
const DELETE = ["branch", "-D", "feat/x"];
const MERGED_AT = "abc123";

/** What each step answers: a merged PR at a clean HEAD, unless the steps replace `gh`. */
function runnerWith(steps: { gh?: Partial<RunResult> } = {}) {
  const gh = steps.gh ?? ok(`[{"number":12,"headRefOid":"${MERGED_AT}"}]`);
  return fakeRunner((command, args) => {
    if (command === "gh") {
      return gh;
    }
    return args[0] === "rev-parse" ? ok(`${MERGED_AT}\n`) : ok("");
  });
}

/** The arguments of each `run` call, in order: the list a test asserts on. */
const argsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => call[1]);

const MAIN_ROOT = "/main";
const AGENT = (name: string) => `${MAIN_ROOT}/.claude/worktrees/${name}`;
const REMOVE = ["worktree", "remove", AGENT("x")];
const entry = (
  path: string,
  branch?: string,
  detached = false,
): WorktreeEntry => ({
  path,
  ...(branch === undefined ? {} : { branch }),
  detached,
  bare: false,
  locked: false,
  prunable: false,
});
const MAIN_CHECKOUT = entry(MAIN_ROOT, "main");
const IN_FOLDER = entry(AGENT("x"), "feat/x");
const DETACHED = entry(AGENT("d"), undefined, true);
const OLD_SIBLING = entry(`${MAIN_ROOT}/.claude/worktrees-old/x`, "feat/old");
const OUTSIDE = entry("/elsewhere/y", "feat/y");

/** A links fake that resolves no alias: each path is its own real path. */
const NO_ALIASES: Links = { realpath: (path) => Promise.resolve(path) };

const classifyIt = (
  fake: ReturnType<typeof runnerWith>,
  entries: WorktreeEntry[],
  terminals: Pick<Terminals, "list"> = new FakeTerminals(),
  links: Links = NO_ALIASES,
) => classifyWorktrees(fake.runner, entries, MAIN_ROOT, terminals, links);

/** The arguments of the `gh` calls only, in order: the one list the merge check makes. */
const ghArgsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.filter((call) => call[0] === "gh").map((call) => call[1]);

describe("classifyWorktrees lists the merged agent worktrees a prune would remove, mutating nothing", () => {
  it("would remove an in-folder branch whose merge check is mergeable", async () => {
    const fake = runnerWith();
    expect(await classifyIt(fake, [IN_FOLDER])).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("keeps the main checkout, a detached worktree, the -old sibling and an outside path, each with a reason", async () => {
    const fake = runnerWith();
    const verdicts = await classifyIt(fake, [
      MAIN_CHECKOUT,
      DETACHED,
      OLD_SIBLING,
      OUTSIDE,
    ]);
    expect(verdicts).toEqual([
      {
        verdict: "kept",
        reason: `${MAIN_ROOT} is the main checkout, which a prune never removes.`,
      },
      {
        verdict: "kept",
        reason: `${AGENT("d")} is detached, so no merged PR can name its branch.`,
      },
      {
        verdict: "kept",
        reason: `${MAIN_ROOT}/.claude/worktrees-old/x is outside ${MAIN_ROOT}/.claude/worktrees/, so it is not an agent worktree.`,
      },
      {
        verdict: "kept",
        reason: `/elsewhere/y is outside ${MAIN_ROOT}/.claude/worktrees/, so it is not an agent worktree.`,
      },
    ]);
  });

  it("keeps an in-folder branch whose merge check stops, with the cause and the fix as its reason", async () => {
    const fake = runnerWith({ gh: ok("[]") });
    expect(await classifyIt(fake, [IN_FOLDER])).toEqual([
      {
        verdict: "kept",
        reason:
          "branch feat/x is unmerged: no merged PR has it as its head. Merge its PR.",
      },
    ]);
  });
});

describe("classifyWorktrees asks gh only about the in-folder branch, and mutates nothing", () => {
  it("asks gh only about the one in-folder branch, never about the main checkout, detached, -old or outside entries", async () => {
    const fake = runnerWith();
    await classifyIt(fake, [
      MAIN_CHECKOUT,
      IN_FOLDER,
      DETACHED,
      OLD_SIBLING,
      OUTSIDE,
    ]);
    expect(ghArgsOf(fake.run)).toEqual([GH]);
  });

  it("mutates nothing: no worktree remove or branch delete runs, even for a mergeable entry", async () => {
    const fake = runnerWith();
    await classifyIt(fake, [MAIN_CHECKOUT, IN_FOLDER, DETACHED, OUTSIDE]);
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
    expect(argsOf(fake.run)).not.toContainEqual(REMOVE);
    expect(argsOf(fake.run)).not.toContainEqual(DELETE);
  });

  it("returns one verdict per entry, in the entries' order", async () => {
    const fake = runnerWith({ gh: ok("[]") });
    const verdicts = await classifyIt(fake, [OUTSIDE, IN_FOLDER, DETACHED]);
    expect(verdicts.map((verdict) => verdict.verdict)).toEqual([
      "kept",
      "kept",
      "kept",
    ]);
    expect(verdicts[1]).toEqual({
      verdict: "kept",
      reason:
        "branch feat/x is unmerged: no merged PR has it as its head. Merge its PR.",
    });
  });
});
