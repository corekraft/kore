import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { mainRoot } from "../runtime/index.js";
import { failed, fakeRunner, ok } from "./fake-runner-support.js";
import { describeFailure } from "./describe-failure.js";
import { place, removeHint } from "./worktree.js";
import { dependencyStoreOn } from "./dependency-store-flag.js";

vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));
vi.mock("./dependency-store-flag.js", () => ({ dependencyStoreOn: vi.fn() }));
vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "npm said no"),
}));

const CREATED = { path: "/main/.claude/worktrees/x", branch: "x" };
const HARNESS = "/main/.claude/worktrees/x/tools/harness";
const KORE = "/main/.claude/worktrees/x/tools/kore";
const ADD = "git worktree add -b x /main/.claude/worktrees/x HEAD";
const BUILD = "npm run build --silent";
const KORE_CLI = "tools/kore/dist/src/cli/cli.js";
const FIND = `find tools/kore/src tools/kore/package.json tools/kore/tsconfig.json -newer ${KORE_CLI} -print -quit`;

const lines = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map(
    (call) => `${String(call[0])} ${(call[1] as string[]).join(" ")}`,
  );

function deps(runner: ReturnType<typeof fakeRunner>): CliDeps {
  return {
    runner: runner.runner,
    cwd: "/main/caller",
    fs: { exists: vi.fn(() => Promise.resolve(false)) },
  } as unknown as CliDeps;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(describeFailure).mockReturnValue("npm said no");
  vi.mocked(dependencyStoreOn).mockResolvedValue(false);
});

describe("place with --worktree and the kore CLI", () => {
  it("builds the kore CLI in the new worktree before the harness bundle, when no kore CLI is built yet", async () => {
    const fake = fakeRunner((command, args) =>
      `${command} ${args.join(" ")}` === FIND ? failed("boom") : ok(),
    );
    expect(await place(deps(fake), { worktree: true }, "x")).toEqual({
      worktree: CREATED,
      cwd: CREATED.path,
      left: ` ${removeHint(CREATED)}`,
    });
    expect(lines(fake.run)).toEqual([
      ADD,
      "npm ci",
      "npm ci",
      FIND,
      BUILD,
      BUILD,
    ]);
    expect(fake.run.mock.calls.map((call) => call[2])).toEqual([
      { cwd: "/main/caller" },
      { cwd: KORE },
      { cwd: HARNESS },
      { cwd: CREATED.path },
      { cwd: KORE },
      { cwd: HARNESS },
    ]);
  });

  it("does not rebuild a kore CLI that is newer than every kore source", async () => {
    const fake = fakeRunner(() => ok());
    expect(await place(deps(fake), { worktree: true }, "x")).toEqual({
      worktree: CREATED,
      cwd: CREATED.path,
      left: ` ${removeHint(CREATED)}`,
    });
    expect(lines(fake.run)).toEqual([ADD, "npm ci", "npm ci", FIND, BUILD]);
  });

  it("rebuilds the kore CLI when a kore source changed after it was built", async () => {
    const fake = fakeRunner((command, args) =>
      `${command} ${args.join(" ")}` === FIND
        ? ok("tools/kore/src/cli/cli.ts\n")
        : ok(),
    );
    await place(deps(fake), { worktree: true }, "x");
    expect(lines(fake.run)).toEqual([
      ADD,
      "npm ci",
      "npm ci",
      FIND,
      BUILD,
      BUILD,
    ]);
    expect(fake.run.mock.calls[4]?.[2]).toEqual({ cwd: KORE });
  });

  it("stops at a failed kore build, names the hostname claim check that needs the CLI, and leaves the worktree behind", async () => {
    const fake = fakeRunner((command, args, options) => {
      const line = `${command} ${args.join(" ")}`;
      if (line === FIND) {
        return failed("boom");
      }
      return line === BUILD && options?.cwd === KORE ? failed("boom") : ok();
    });
    expect(await place(deps(fake), { worktree: true }, "x")).toEqual({
      error: `Building the kore CLI failed in the new worktree: npm said no. Run \`npm run build\` in tools/kore to see the compile error. Until the kore CLI is built, the judge's hostname claim check refuses every claim change. ${removeHint(CREATED)}`,
    });
    expect(lines(fake.run)).toEqual([ADD, "npm ci", "npm ci", FIND, BUILD]);
  });
});
