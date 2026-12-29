import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

const MERGE_TREE = "git merge-tree --write-tree --name-only origin/main HEAD";

describe("quick checks refuse only a real conflict with origin/main, decided by git merge-tree", () => {
  it("refuses a branch that conflicts with origin/main, and names the conflicted files and the merge repair", async () => {
    const { context } = contextWith([], {
      [MERGE_TREE]: {
        code: 1,
        stdout: "1234\nsrc/a.ts\n\nAuto-merging src/a.ts\n",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "conflicts with origin/main in src/a.ts",
    );
  });

  it("passes a branch that is only behind origin/main, and runs no merge of its own", async () => {
    const { context, run } = contextWith([], {
      [MERGE_TREE]: { code: 0, stdout: "1234\n", stderr: "" },
    });
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
    expect(run.mock.calls.some(([, args]) => args[0] === "merge")).toBe(false);
  });

  it("checks the named --base, not main, for a conflict", async () => {
    const { context } = contextWith(
      [],
      {
        "git merge-tree --write-tree --name-only origin/release HEAD": {
          code: 1,
          stdout: "1234\nsrc/b.ts\n",
          stderr: "",
        },
      },
      [],
      { base: "release" },
    );
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "conflicts with origin/release in src/b.ts",
    );
  });

  it("says the check could not run, and names git 2.38, when merge-tree fails for another reason", async () => {
    const { context } = contextWith([], {
      [MERGE_TREE]: {
        code: 129,
        stdout: "",
        stderr: "unknown option `write-tree'",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "git 2.38",
    );
  });

  it("runs the branch check before the tests of the changed specs", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context, run } = contextWith([spec], {
      [MERGE_TREE]: {
        code: 1,
        stdout: "1234\nsrc/a.ts\n",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "conflicts with origin/main",
    );
    expect(run.mock.calls.some(([command]) => command === "mise")).toBe(false);
  });
});

describe("quick checks fetch only the base first, and go on with the local copy when the fetch fails", () => {
  it("fetches only the named base before it checks, and names no other ref", async () => {
    const { context, run } = contextWith([], {}, [], { base: "release" });
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls[0]).toEqual([
      "git",
      ["fetch", "--quiet", "origin", "release"],
      { cwd: "/repo" },
    ]);
  });

  it("warns on stderr, and refuses nothing, when the fetch fails: the local copy is checked", async () => {
    const { context, stderr } = contextWith([], {
      "git fetch --quiet origin main": {
        code: 128,
        stdout: "",
        stderr: "unable to access github: Could not resolve host",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "warning: could not fetch origin/main: unable to access github",
      ),
    );
  });
});
