import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { FAILED } from "./output.js";
import {
  MERGE_BASE_FLAG,
  mergeBaseGate,
  mergeBaseOn,
} from "./spawn-bundle-merge-base.js";

vi.mock("../flag/index.js", async (original) => ({
  ...(await original<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const STAMP = "abc1234";
const ROOT = "/repo";
const MAIN = "/main";
const BASE = "9f8e7d6c5b4a3210";
const SHORT = "9f8e7d6c5b4a";
const LINK = "1a2b3c";
const LEAD = `The lead of the product runs \`harness bundle build --worktree ${ROOT}\` from its own terminal, then reruns session spawn. If bundle build refuses this head, or session spawn still refuses, report blocked to your lead with that refusal.`;
const STAMP_OF = () => STAMP;
const MERGE_BASE = "merge-base HEAD origin/main";
const FRESH = `diff --name-only ${STAMP} ${BASE} -- tools/harness`;
const LISTING = `ls-tree -r ${BASE} -- .claude`;
const LINKED_LISTING = `120000 blob ${LINK}\t.claude/skills/review`;
const CAT = `cat-file blob ${LINK}`;
const HOLD = `diff --name-only ${BASE} HEAD -- .claude .mcp.json`;
const HOLD_LINKED = `diff --name-only ${BASE} HEAD -- .claude .mcp.json skills`;

type Answer = { code: number; stdout: string; stderr: string };
const ok = (stdout: string): Answer => ({ code: 0, stdout, stderr: "" });

let deps: FakeDeps;

function gitAnswers(answers: Readonly<Record<string, Answer>>) {
  deps.runner.run.mockImplementation((command, args) =>
    Promise.resolve(
      command === "git" ? (answers[args.join(" ")] ?? ok("")) : ok("0\n"),
    ),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  deps = fakeDeps();
});

describe("mergeBaseGate compares every role's bundle with the merge base of the head and origin/main", () => {
  it("spawns a writer whose head changes tools/harness, from the bundle of the merge base, and asks origin/main nothing", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [FRESH]: ok(""),
      [`diff --name-only ${STAMP} HEAD -- tools/harness`]: ok(
        "tools/harness/src/a.ts\n",
      ),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toBeUndefined();
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses a writer whose bundle does not match the merge base, saying how many files differ and not that the bundle is older", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [FRESH]: ok("tools/harness/src/a.ts\ntools/harness/src/b.ts\n"),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) does not match the sources under tools/harness at the merge base ${SHORT}: 2 files differ. ${LEAD}`,
      code: FAILED,
    });
  });

  it("refuses, with the fetch and a rerun, when git cannot find the merge base of this head with origin/main", async () => {
    gitAnswers({
      [MERGE_BASE]: { code: 128, stdout: "", stderr: "fatal: no merge base\n" },
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toEqual({
      error: `Could not find the merge base of this head with origin/main: fatal: no merge base. Run \`git fetch origin main\`, then rerun session spawn. If the fetch does not fix it, the head has no common history with main. Report blocked to your lead with this message.`,
      code: FAILED,
    });
  });

  it("refuses with git's reason and the lead's line when git cannot compare the bundle with the merge base", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [FRESH]: { code: 128, stdout: "", stderr: "fatal: bad revision\n" },
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toEqual({
      error: `Could not compare the harness bundle (${STAMP}) with the merge base of this head: fatal: bad revision. ${LEAD}`,
      code: FAILED,
    });
  });

  it("refuses with the lead's line when the bundle carries no stamp, and runs no git", async () => {
    await expect(
      mergeBaseGate(deps, ROOT, () => undefined, "writer"),
    ).resolves.toEqual({
      error: `The harness bundle has no commit stamp, so it cannot be compared with the sources under tools/harness at the merge base. ${LEAD}`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
  });
});

describe("mergeBaseGate holds a Reviewer's head that changes a definition since the merge base", () => {
  it("holds a Reviewer whose head changes .claude, before any bundle is compared", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [LISTING]: ok(""),
      [HOLD]: ok(".claude/skills/review/SKILL.md\n"),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "principles-review"),
    ).resolves.toEqual({
      error: `The head changes 1 file in the definitions (.claude, .mcp.json) since its merge base ${SHORT}. The Reviewer reads its own definition from these paths, so hold this head. Report blocked to your lead.`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      ["diff", "--name-only", STAMP, BASE, "--", "tools/harness"],
      expect.anything(),
    );
  });

  it("holds a Reviewer whose head changes a folder that a .claude symlink points to, and names that folder", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [LISTING]: ok(LINKED_LISTING),
      [CAT]: ok("../../skills/review\n"),
      [HOLD_LINKED]: ok("skills/review/index.md\n"),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "principles-review"),
    ).resolves.toEqual({
      error: `The head changes 1 file in the definitions (.claude, .mcp.json, skills) since its merge base ${SHORT}. The Reviewer reads its own definition from these paths, so hold this head. Report blocked to your lead.`,
      code: FAILED,
    });
  });

  it("does not hold a writer whose head changes a definition, and compares its bundle with the merge base", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [FRESH]: ok(""),
      [HOLD]: ok(".claude/skills/review/SKILL.md\n"),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toBeUndefined();
  });
});

describe("mergeBaseOn reads the spawn-bundle-merge-base flag from the main checkout's local overlay, never from the head", () => {
  const overlay = (features: Record<string, boolean>) => ({
    environment: "local",
    path: "p",
    text: "",
    features,
  });

  it("is on when the main checkout's local overlay turns the flag on", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ [MERGE_BASE_FLAG]: true }),
    );

    await expect(mergeBaseOn(deps)).resolves.toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(deps.fs, MAIN, "local");
  });

  it("is off when the main checkout's local overlay has the flag off or does not name it", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));

    await expect(mergeBaseOn(deps)).resolves.toBe(false);
  });

  it("is off, without reading any overlay, when the main checkout is not known", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    await expect(mergeBaseOn(deps)).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("is off, without reading an overlay, when the main checkout has no local environment", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue([]);

    await expect(mergeBaseOn(deps)).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("gives a warning, and takes the flag as off, when the main checkout's overlay cannot be read", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay"));

    await expect(mergeBaseOn(deps)).resolves.toEqual({
      warning: `The local overlay of the main checkout cannot be read, so the check of main is used, and spawn-bundle-merge-base is taken as off: bad overlay. Fix ${MAIN}/infra/environments/local/environment.yaml, then rerun session spawn.`,
    });
  });

  it("gives a warning, and takes the flag as off, when the main checkout's environments cannot be listed", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockRejectedValue(
      new FlagError("bad environments"),
    );

    await expect(mergeBaseOn(deps)).resolves.toEqual({
      warning: `The local overlay of the main checkout cannot be read, so the check of main is used, and spawn-bundle-merge-base is taken as off: bad environments. Fix ${MAIN}/infra/environments/local/environment.yaml, then rerun session spawn.`,
    });
  });
});

describe("mergeBaseGate passes on an error that is not from git, instead of turning it into advice", () => {
  it("passes on an error that is not from git, when the merge base is looked up", async () => {
    deps.runner.run.mockRejectedValue(new Error("spawn ENOENT"));

    await expect(mergeBaseGate(deps, ROOT, STAMP_OF, "writer")).rejects.toThrow(
      "spawn ENOENT",
    );
  });

  it("passes on an error that is not from git, when the bundle is compared with the merge base", async () => {
    deps.runner.run.mockImplementation((_command, args) => {
      if (args.join(" ") === FRESH) {
        return Promise.reject(new Error("spawn ENOENT"));
      }
      return Promise.resolve(
        ok(args.join(" ") === MERGE_BASE ? `${BASE}\n` : ""),
      );
    });

    await expect(mergeBaseGate(deps, ROOT, STAMP_OF, "writer")).rejects.toThrow(
      "spawn ENOENT",
    );
  });
});

describe("mergeBaseGate holds a Reviewer whose definitions carry an uncommitted or untracked file", () => {
  it("holds a Reviewer whose definition has an untracked file, and says to remove it, not commit it", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [LISTING]: ok(""),
      [HOLD]: ok(""),
      "status --porcelain -- .claude .mcp.json": ok(
        "?? .claude/skills/new/SKILL.md\n",
      ),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "principles-review"),
    ).resolves.toEqual({
      error: `The head leaves 1 uncommitted or untracked file in the definitions (.claude, .mcp.json). The Reviewer reads its own definition from these paths, so hold this head. Remove those files, then rerun session spawn. Committing them does not lift the hold. Report blocked to your lead.`,
      code: FAILED,
    });
  });
});
