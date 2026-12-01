import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { failed, fakeRunner, ok } from "./fake-runner-support.js";
import { ignoredStop } from "./close-worktree-ignored.js";
import { describeFailure } from "./describe-failure.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));

const PATH = "/main/.claude/worktrees/x";
const NOT_DELETABLE = "Delete it or move it out of the worktree.";
const LIST = ["status", "--porcelain", "--ignored", "-uall", "--"];
const EXPAND = (dir: string) => [...LIST, dir];

/** A fake runner that answers only the `-uall` listing of an ignored directory with `listed`; any other call is a failure. */
function listingWith(listed: Partial<RunResult> = ok("")) {
  return fakeRunner((_command, args) =>
    args.includes("-uall")
      ? listed
      : failed(`unexpected call: ${args.join(" ")}`),
  );
}

/** The arguments of each `run` call, in order: the list a test asserts on. */
const argsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => call[1]);

beforeEach(() => {
  vi.mocked(describeFailure).mockReturnValue("git said no");
});

describe("ignoredStop passes a worktree whose ignored entries are all on the deletable list", () => {
  it.each([
    [
      "build outputs, node_modules and dist directories",
      [
        "!! skills/bin/",
        "!! tools/harness/node_modules/",
        "!! tools/kore/dist/",
      ],
      "!! skills/bin/harness.mjs\n!! skills/bin/hook-client.mjs\n!! skills/bin/harness.mjs.1.tmp\n",
    ],
    [
      "a collapsed directory whose files are all under node_modules or dist",
      ["!! tools/"],
      "!! tools/harness/node_modules/x/i.js\n!! tools/kore/dist/a.js\n",
    ],
  ])(
    "returns no refusal for a worktree whose ignored entries are only %s",
    async (_, lines, listed) => {
      const fake = listingWith(ok(listed));
      expect(await ignoredStop(fake.runner, PATH, lines)).toBeUndefined();
    },
  );
});

describe("ignoredStop refuses a worktree whose ignored file is not on the deletable list, naming that file", () => {
  it.each([
    [
      "a file named dist, since only a directory of that name is deletable",
      ["!! dist"],
      "",
      "dist",
    ],
    [
      "a non-build file under skills/bin",
      ["!! skills/bin/"],
      "!! skills/bin/harness.mjs\n!! skills/bin/secret.key\n",
      "skills/bin/secret.key",
    ],
    [
      "a directory off the list, by its first file",
      ["!! tools/kore/.husky/_/"],
      "!! tools/kore/.husky/_/husky.sh\n",
      "tools/kore/.husky/_/husky.sh",
    ],
  ])("refuses for %s", async (_, lines, listed, file) => {
    const fake = listingWith(ok(listed));
    expect(await ignoredStop(fake.runner, PATH, lines)).toEqual({
      cause: `worktree ${PATH} holds ignored file ${file}, which is not deletable.`,
      fix: NOT_DELETABLE,
    });
  });

  it("names an ignored .env at the top of the worktree, and lists nothing, since a file is its own path", async () => {
    const fake = listingWith();
    expect(await ignoredStop(fake.runner, PATH, ["!! .env"])).toEqual({
      cause: `worktree ${PATH} holds ignored file .env, which is not deletable.`,
      fix: NOT_DELETABLE,
    });
    expect(argsOf(fake.run)).toEqual([]);
  });

  it("says to fix the worktree when its ignored files cannot be listed", async () => {
    vi.mocked(describeFailure).mockReturnValue("boom");
    const fake = listingWith(failed("boom"));
    expect(await ignoredStop(fake.runner, PATH, ["!! skills/bin/"])).toEqual({
      cause: `could not list the ignored files of skills/bin in worktree ${PATH}: boom.`,
      fix: `Fix the worktree at ${PATH}.`,
    });
    expect(argsOf(fake.run)).toEqual([EXPAND("skills/bin")]);
  });
});
