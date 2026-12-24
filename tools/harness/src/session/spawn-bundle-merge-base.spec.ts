import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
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

const STAMP = "abc1234";
const ROOT = "/repo";
const BASE = "9f8e7d6c5b4a3210";
const SHORT = "9f8e7d6c5b4a";
const LINK = "1a2b3c";
const LEAD = `The lead of the product runs \`harness bundle build --worktree ${ROOT}\` from its own terminal, then reruns session spawn. A writer reports blocked to its lead with that line.`;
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

  it("refuses a writer whose bundle is behind the merge base, naming the merge base and the lead's line", async () => {
    gitAnswers({
      [MERGE_BASE]: ok(`${BASE}\n`),
      [FRESH]: ok("tools/harness/src/a.ts\ntools/harness/src/b.ts\n"),
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness at the merge base ${SHORT}: 2 files changed since. ${LEAD}`,
      code: FAILED,
    });
  });

  it("refuses when git finds no merge base, naming git's reason and the lead's line", async () => {
    gitAnswers({
      [MERGE_BASE]: { code: 128, stdout: "", stderr: "fatal: no merge base\n" },
    });

    await expect(
      mergeBaseGate(deps, ROOT, STAMP_OF, "writer"),
    ).resolves.toEqual({
      error: `Could not compare the harness bundle (${STAMP}) with the merge base of this head: fatal: no merge base. ${LEAD}`,
      code: FAILED,
    });
  });

  it("refuses with the lead's line when the bundle carries no stamp, and runs no git", async () => {
    await expect(
      mergeBaseGate(deps, ROOT, () => undefined, "writer"),
    ).resolves.toEqual({
      error: `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${LEAD}`,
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

describe("mergeBaseOn reads the spawn-bundle-merge-base flag from the worktree's local overlay", () => {
  const overlay = (features: Record<string, boolean>) => ({
    environment: "local",
    path: "p",
    text: "",
    features,
  });

  it("is on when the local overlay turns the flag on", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ [MERGE_BASE_FLAG]: true }),
    );

    await expect(mergeBaseOn(deps.fs, ROOT)).resolves.toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(deps.fs, ROOT, "local");
  });

  it("is off when the local overlay has the flag off or does not name it", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));

    await expect(mergeBaseOn(deps.fs, ROOT)).resolves.toBe(false);
  });

  it("is off, without reading an overlay, when the worktree has no local environment", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    await expect(mergeBaseOn(deps.fs, ROOT)).resolves.toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
