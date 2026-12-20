import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { mainRoot } from "../runtime/index.js";
import { installDependencies } from "./dependency-store.js";
import { dependencyStoreOn } from "./dependency-store-flag.js";
import { fakeRunner, ok } from "./fake-runner-support.js";
import { nodeLinkTree } from "./link-tree.js";
import { place, removeHint } from "./worktree.js";

vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));
vi.mock("./registry.js", () => ({ SessionRegistry: { open: vi.fn() } }));
vi.mock("./dependency-store.js", () => ({ installDependencies: vi.fn() }));
vi.mock("./dependency-store-flag.js", () => ({ dependencyStoreOn: vi.fn() }));
vi.mock("./link-tree.js", () => ({ nodeLinkTree: {} }));
vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "npm said no"),
}));

const CREATED = { path: "/main/.claude/worktrees/x", branch: "x" };
const HARNESS = "/main/.claude/worktrees/x/tools/harness";
const KORE = "/main/.claude/worktrees/x/tools/kore";
const ADD = "git worktree add -b x /main/.claude/worktrees/x HEAD";
const ADD_WITHOUT_CHECKOUT_HOOK =
  "git -c core.hooksPath=/dev/null worktree add -b x /main/.claude/worktrees/x HEAD";
const BUILD = "npm run build --silent";
const FIND =
  "find tools/kore/src tools/kore/package.json tools/kore/tsconfig.json -newer tools/kore/dist/src/cli/cli.js -print -quit";

const runnerFailing = () => fakeRunner(() => ok());
const lines = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map(
    (call) => `${String(call[0])} ${(call[1] as string[]).join(" ")}`,
  );
const exists = vi.fn<(path: string) => Promise<boolean>>();

function deps(runner: ReturnType<typeof fakeRunner>): CliDeps {
  return {
    runner: runner.runner,
    cwd: "/main/caller",
    fs: { exists },
  } as unknown as CliDeps;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(mainRoot).mockResolvedValue("/main");
  exists.mockResolvedValue(false);
});

describe("place with --worktree and the worktree-dependency-store flag on", () => {
  const RUNTIME = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  };

  beforeEach(() => {
    vi.mocked(dependencyStoreOn).mockResolvedValue(true);
    vi.mocked(installDependencies).mockResolvedValue({});
  });

  it("adds the worktree with the checkout hook off, so installing from the store runs no npm ci, and still builds the harness bundle", async () => {
    const fake = runnerFailing();
    expect(await place(deps(fake), { worktree: true }, "x")).toEqual({
      worktree: CREATED,
      cwd: CREATED.path,
      left: ` ${removeHint(CREATED)}`,
    });
    expect(dependencyStoreOn).toHaveBeenCalledWith(expect.anything(), "/main");
    expect(vi.mocked(installDependencies).mock.calls).toEqual([
      [
        expect.anything(),
        nodeLinkTree,
        RUNTIME,
        { main: "/main", dir: KORE, name: "kore" },
      ],
      [
        expect.anything(),
        nodeLinkTree,
        RUNTIME,
        { main: "/main", dir: HARNESS, name: "harness" },
      ],
    ]);
    expect(lines(fake.run)).toEqual([ADD_WITHOUT_CHECKOUT_HOOK, FIND, BUILD]);
  });

  it("stops at a failed install, leaving the worktree behind with a removal hint and no build", async () => {
    vi.mocked(installDependencies).mockResolvedValueOnce({
      error: "npm ci failed for kore in the new worktree: npm said no.",
    });
    const fake = runnerFailing();
    expect(await place(deps(fake), { worktree: true }, "x")).toEqual({
      error: `npm ci failed for kore in the new worktree: npm said no. ${removeHint(CREATED)}`,
    });
    expect(installDependencies).toHaveBeenCalledTimes(1);
    expect(lines(fake.run)).toEqual([ADD_WITHOUT_CHECKOUT_HOOK]);
  });
});

describe("place with --worktree and the worktree-dependency-store flag off", () => {
  it("never touches the dependency store, and runs npm ci in both packages", async () => {
    vi.mocked(dependencyStoreOn).mockResolvedValue(false);
    const fake = runnerFailing();
    await place(deps(fake), { worktree: true }, "x");
    expect(installDependencies).not.toHaveBeenCalled();
    expect(lines(fake.run)).toEqual([ADD, "npm ci", "npm ci", FIND, BUILD]);
  });

  it("never reads the flag without --worktree", async () => {
    await place(deps(runnerFailing()), {}, "x");
    expect(dependencyStoreOn).not.toHaveBeenCalled();
  });
});
