import { describe, expect, it, vi } from "vitest";
import type { Links } from "../runtime/index.js";
import {
  FakeTerminals,
  terminalError,
  type Terminals,
} from "../terminal/index.js";
import { classifyWorktrees } from "./close-worktree.js";
import { fakeRunner, ok } from "./fake-runner-support.js";
import type { WorktreeEntry } from "./worktree-list.js";

const MAIN_ROOT = "/main";
const AGENT = (name: string) => `${MAIN_ROOT}/.claude/worktrees/${name}`;
const X = AGENT("x");
const entry = (path: string, branch = "feat/x"): WorktreeEntry => ({
  path,
  branch,
  detached: false,
  bare: false,
  locked: false,
  prunable: false,
});
const IN_FOLDER = entry(X);

function mergeable() {
  return fakeRunner((command, args) => {
    if (command === "gh") {
      return ok(`[{"number":12,"headRefOid":"abc123"}]`);
    }
    if (args[0] === "rev-parse") {
      return ok("abc123\n");
    }
    return ok("");
  });
}

function linksWith(
  aliases: Record<string, string> = {},
  failures: Record<string, string> = {},
): Links {
  return {
    realpath: (path) => {
      const code = failures[path];
      if (code !== undefined) {
        return Promise.reject(
          Object.assign(new Error(`${code}: realpath '${path}'`), { code }),
        );
      }
      return Promise.resolve(aliases[path] ?? path);
    },
  };
}

async function startAt(terminals: FakeTerminals, cwd: string): Promise<string> {
  const started = await terminals.run({ argv: ["claude"], cwd });
  if (!("id" in started)) {
    throw new Error(started.error.message);
  }
  return started.id;
}

const classify = (
  fake: ReturnType<typeof mergeable>,
  entries: WorktreeEntry[],
  terminals: Pick<Terminals, "list">,
  links: Links = linksWith(),
) => classifyWorktrees(fake.runner, entries, MAIN_ROOT, terminals, links);

const keptByTerminal = (id: string, path: string) => ({
  verdict: "kept",
  reason: `${path} has a live hc terminal ${id} at it, so a prune keeps it.`,
});

describe("classifyWorktrees keeps a worktree that a live hc terminal is at, with the terminal's id as its reason", () => {
  it("keeps the worktree a live terminal is at, naming the terminal, though its branch is mergeable", async () => {
    const terminals = new FakeTerminals();
    const id = await startAt(terminals, X);
    expect(await classify(mergeable(), [IN_FOLDER], terminals)).toEqual([
      keptByTerminal(id, X),
    ]);
  });

  it("keeps the worktree when the live terminal's cwd is a symlink to the worktree", async () => {
    const terminals = new FakeTerminals();
    const id = await startAt(terminals, "/alias/x");
    const links = linksWith({ "/alias/x": X });
    expect(await classify(mergeable(), [IN_FOLDER], terminals, links)).toEqual([
      keptByTerminal(id, X),
    ]);
  });

  it("keeps the worktree when the worktree's own path is the symlink and the terminal is at the real path", async () => {
    const terminals = new FakeTerminals();
    const id = await startAt(terminals, "/real/x");
    const links = linksWith({ [X]: "/real/x" });
    expect(await classify(mergeable(), [IN_FOLDER], terminals, links)).toEqual([
      keptByTerminal(id, X),
    ]);
  });

  it("keeps the worktree when a live terminal's cwd is inside it, in a subfolder", async () => {
    const terminals = new FakeTerminals();
    const id = await startAt(terminals, `${X}/src/deep`);
    expect(await classify(mergeable(), [IN_FOLDER], terminals)).toEqual([
      keptByTerminal(id, X),
    ]);
  });

  it("keeps a live worktree without asking gh or git anything, since the terminal is reason enough", async () => {
    const terminals = new FakeTerminals();
    await startAt(terminals, X);
    const fake = mergeable();
    await classify(fake, [IN_FOLDER], terminals);
    expect(fake.run).not.toHaveBeenCalled();
  });
});

describe("classifyWorktrees keeps a worktree only for a live terminal at it", () => {
  it("would remove a worktree whose terminal at it has finished", async () => {
    const terminals = new FakeTerminals();
    const id = await startAt(terminals, X);
    terminals.finish(id, 0);
    expect(await classify(mergeable(), [IN_FOLDER], terminals)).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("would remove a worktree when the only live terminal is in a sibling worktree", async () => {
    const terminals = new FakeTerminals();
    await startAt(terminals, AGENT("y"));
    expect(await classify(mergeable(), [IN_FOLDER], terminals)).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("would remove a worktree when the only live terminal is in a sibling whose name starts with its name", async () => {
    const terminals = new FakeTerminals();
    await startAt(terminals, AGENT("x-old"));
    expect(await classify(mergeable(), [IN_FOLDER], terminals)).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("counts a terminal whose cwd is missing (ENOENT) as no match, so the worktree would be removed", async () => {
    const terminals = new FakeTerminals();
    await startAt(terminals, "/gone/x");
    const links = linksWith({}, { "/gone/x": "ENOENT" });
    expect(await classify(mergeable(), [IN_FOLDER], terminals, links)).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("counts a worktree whose own path is missing (ENOENT) as no match, so the worktree would be removed", async () => {
    const terminals = new FakeTerminals();
    await startAt(terminals, X);
    const links = linksWith({}, { [X]: "ENOENT" });
    expect(await classify(mergeable(), [IN_FOLDER], terminals, links)).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("marks the worktree unchecked, naming the terminal, when a live terminal's cwd fails with EACCES, and never says would remove", async () => {
    const terminals = new FakeTerminals();
    const id = await startAt(terminals, "/denied/x");
    const links = linksWith({}, { "/denied/x": "EACCES" });
    expect(await classify(mergeable(), [IN_FOLDER], terminals, links)).toEqual([
      {
        verdict: "unchecked",
        reason: `${X} cannot be checked for a live hc terminal: could not resolve the cwd of hc terminal ${id}: EACCES: realpath '/denied/x'. Fix that terminal's cwd or its permissions.`,
      },
    ]);
  });

  it("keeps the worktree when its own path fails with EACCES, and never says would remove", async () => {
    const terminals = new FakeTerminals();
    const links = linksWith({}, { [X]: "EACCES" });
    expect(await classify(mergeable(), [IN_FOLDER], terminals, links)).toEqual([
      {
        verdict: "kept",
        reason: `${X} cannot be checked for a live hc terminal: its path could not be resolved: EACCES: realpath '${X}'. Fix the worktree at ${X} or its permissions.`,
      },
    ]);
  });
});

describe("classifyWorktrees rethrows a rejection that is not a filesystem error", () => {
  it("rethrows a programming error from realpath, and does not keep the worktree as a permission failure", async () => {
    const bug: Links = {
      realpath: () =>
        Promise.reject(new TypeError("cannot read properties of undefined")),
    };
    const fake = mergeable();
    await expect(
      classify(fake, [IN_FOLDER], new FakeTerminals(), bug),
    ).rejects.toThrow(TypeError);
    expect(fake.run).not.toHaveBeenCalled();
  });

  it("rethrows a non-Error rejection rather than reading it as a filesystem failure", async () => {
    const thrown: Links = { realpath: () => Promise.reject("boom") };
    await expect(
      classify(mergeable(), [IN_FOLDER], new FakeTerminals(), thrown),
    ).rejects.toBe("boom");
  });
});

describe("classifyWorktrees keeps a worktree that no hc check applies to, even when hc cannot list its terminals", () => {
  const unlistable: Pick<Terminals, "list"> = {
    list: () =>
      Promise.resolve(terminalError("unavailable", "hc is not installed")),
  };

  it("keeps the main checkout as kept, not unchecked, since no hc check applies to it", async () => {
    expect(
      await classify(mergeable(), [entry(MAIN_ROOT, "main")], unlistable),
    ).toEqual([
      {
        verdict: "kept",
        reason: `${MAIN_ROOT} is the main checkout, which a prune never removes.`,
      },
    ]);
  });

  it("keeps a worktree outside the agent folder as kept, not unchecked, since no hc check applies to it", async () => {
    expect(
      await classify(mergeable(), [entry("/elsewhere/y")], unlistable),
    ).toEqual([
      {
        verdict: "kept",
        reason:
          "/elsewhere/y is outside /main/.claude/worktrees/, so it is not an agent worktree.",
      },
    ]);
  });
});

describe("classifyWorktrees marks every in-folder worktree unchecked when hc cannot list its terminals", () => {
  it("marks the worktree unchecked, names the listing's failure, and asks gh nothing", async () => {
    const unlistable: Pick<Terminals, "list"> = {
      list: () =>
        Promise.resolve(terminalError("unavailable", "hc is not installed")),
    };
    const fake = mergeable();
    expect(await classify(fake, [IN_FOLDER], unlistable)).toEqual([
      {
        verdict: "unchecked",
        reason: `${X} cannot be checked for a live hc terminal: could not list the hc terminals: hc is not installed. Fix hc (for example with \`hc --version\`).`,
      },
    ]);
    expect(fake.run).not.toHaveBeenCalled();
  });

  it("uses the listing error's own hint as the fix when it has one", async () => {
    const unlistable: Pick<Terminals, "list"> = {
      list: () =>
        Promise.resolve(
          terminalError(
            "unavailable",
            "hc is not installed",
            "install hc, then rerun.",
          ),
        ),
    };
    expect(await classify(mergeable(), [IN_FOLDER], unlistable)).toEqual([
      {
        verdict: "unchecked",
        reason: `${X} cannot be checked for a live hc terminal: could not list the hc terminals: hc is not installed. install hc, then rerun.`,
      },
    ]);
  });

  it("reads the terminals once, unfiltered, however many worktrees it classifies", async () => {
    const terminals = new FakeTerminals();
    const list = vi.spyOn(terminals, "list");
    await classify(
      mergeable(),
      [IN_FOLDER, entry(AGENT("y"), "feat/y")],
      terminals,
    );
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith();
  });
});
