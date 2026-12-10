import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { featureNamesOf, flagNamesOf } from "./pr-open-flag-names.js";
import { linkPathsOf } from "./pr-open-links.js";
import { referencesGate } from "./pr-open-references.js";

vi.mock("./pr-open-links.js", () => ({
  linkPathsOf: vi.fn<typeof linkPathsOf>(),
}));
vi.mock("./pr-open-flag-names.js", () => ({
  flagNamesOf: vi.fn<typeof flagNamesOf>(),
  featureNamesOf: vi.fn<typeof featureNamesOf>(),
}));

type Done = { code: number; stdout: string; stderr: string };
const OK: Done = { code: 0, stdout: "", stderr: "" };
const OVERLAY = "infra/environments/local/environment.yaml";
const BODY = "Summary.\n";
const run = vi.fn<Runner["run"]>();

function gitAnswers(answers: Record<string, Partial<Done>>): void {
  run.mockImplementation((_command, args) => {
    const done = answers[args.join(" ")];
    return Promise.resolve({ ...OK, ...done });
  });
}

const LISTING = `${OVERLAY}\n`;
const LIST = "ls-tree -r --name-only HEAD -- infra/environments";
const SHOW = `show HEAD:${OVERLAY}`;
const DIFF = "diff --no-color --no-ext-diff -M origin/main...HEAD";

beforeEach(() => {
  run.mockReset();
  vi.mocked(linkPathsOf).mockReset();
  vi.mocked(linkPathsOf).mockReturnValue([]);
  vi.mocked(flagNamesOf).mockReset();
  vi.mocked(flagNamesOf).mockReturnValue([]);
  vi.mocked(featureNamesOf).mockReset();
  vi.mocked(featureNamesOf).mockReturnValue([]);
});

describe("referencesGate passes a body whose links exist and whose flags hold at HEAD", () => {
  it("accepts a body whose link files exist and whose flags an overlay at HEAD declares", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/a.md"]);
    vi.mocked(flagNamesOf).mockReturnValue(["loop-scorecard"]);
    vi.mocked(featureNamesOf).mockReturnValue(["loop-scorecard"]);
    gitAnswers({ [LIST]: { stdout: LISTING }, [SHOW]: { stdout: "{}" } });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).resolves.toEqual([]);
  });

  it("reads the overlays from HEAD through git, not from the working tree", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-scorecard"]);
    vi.mocked(featureNamesOf).mockReturnValue(["loop-scorecard"]);
    gitAnswers({ [LIST]: { stdout: LISTING }, [SHOW]: { stdout: "{}" } });
    await referencesGate({ run }, "/repo", BODY, "enforce");
    expect(run).toHaveBeenCalledWith("git", ["show", `HEAD:${OVERLAY}`], {
      cwd: "/repo",
    });
  });

  it("reads no diff when every flag is declared at HEAD", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-scorecard"]);
    vi.mocked(featureNamesOf).mockReturnValue(["loop-scorecard"]);
    gitAnswers({ [LIST]: { stdout: LISTING }, [SHOW]: { stdout: "{}" } });
    await referencesGate({ run }, "/repo", BODY, "enforce");
    expect(run).not.toHaveBeenCalledWith(
      "git",
      expect.arrayContaining(["diff"]),
      expect.anything(),
    );
  });

  it("reads git for nothing when the body names no link and no flag", async () => {
    await referencesGate({ run }, "/repo", BODY, "enforce");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("referencesGate refuses a link whose file HEAD does not have, naming it", () => {
  it("names the missing path and says how to fix it", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/decisions/gone.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/decisions/gone.md": {
        code: 128,
        stderr: "fatal: path 'docs/decisions/gone.md' does not exist in 'HEAD'",
      },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow(
      "docs/decisions/gone.md: no such file at HEAD. Fix the link to a file that exists, or remove it.",
    );
  });

  it("names a file that is in the working tree but not committed, with the commit as the fix", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/new.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/new.md": {
        code: 128,
        stderr: "fatal: path 'docs/new.md' exists on disk, but not in 'HEAD'",
      },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow(
      "docs/new.md: exists in the working tree but is not committed to HEAD. Commit the file, or remove the link.",
    );
  });

  it("accepts a link to the repository root, which always exists", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["."]);
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).resolves.toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });

  it("reports a git failure with git's message, not as a missing file", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/a.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/a.md": {
        code: 128,
        stderr: "fatal: not a git repository",
      },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow(
      "git could not check docs/a.md at HEAD: fatal: not a git repository",
    );
  });

  it("refuses a link that climbs out of the repository, naming it, without asking git", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["../../docs/x.md"]);
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow("../../docs/x.md: points outside the repository");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("referencesGate refuses a backticked flag that no overlay at HEAD declares and the diff does not add", () => {
  it("names the flag and says how to fix it", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-missing"]);
    gitAnswers({
      [LIST]: { stdout: LISTING },
      [SHOW]: { stdout: "{}" },
      [DIFF]: { stdout: "+ an unrelated line\n" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow(
      "`loop-missing`: no environment overlay at HEAD declares it, and the diff does not add it. Declare it in an environment overlay",
    );
  });

  it("refuses a flag that only a removed line names, or a longer name that contains it", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-x"]);
    gitAnswers({
      [LIST]: { stdout: LISTING },
      [SHOW]: { stdout: "{}" },
      [DIFF]: { stdout: "- Turn on `loop-x`\n+ Turn on `loop-xy` now\n" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow("`loop-x`: no environment overlay at HEAD declares it");
  });

  it("accepts the flag when any added line of the diff names it", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-new"]);
    gitAnswers({
      [LIST]: { stdout: LISTING },
      [SHOW]: { stdout: "{}" },
      [DIFF]: { stdout: "+ Turn on `loop-new` for the rollout.\n" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).resolves.toEqual([]);
  });

  it("names the git command that could not write the diff", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-missing"]);
    gitAnswers({
      [LIST]: { stdout: LISTING },
      [SHOW]: { stdout: "{}" },
      [DIFF]: { code: 128, stderr: "fatal: bad revision" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow("git could not write the diff from origin/main to HEAD");
  });
});

describe("referencesGate in audit mode warns about an unknown flag and still refuses a missing link", () => {
  it("warns, and does not refuse, an unknown flag in audit mode", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-missing"]);
    gitAnswers({
      [LIST]: { stdout: LISTING },
      [SHOW]: { stdout: "{}" },
      [DIFF]: { stdout: "+ an unrelated line\n" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "audit"),
    ).resolves.toEqual([
      expect.stringContaining(
        "`loop-missing`: no environment overlay at HEAD declares it",
      ),
    ]);
  });

  it("warns, and does not refuse, when an overlay cannot be read in audit mode", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-scorecard"]);
    gitAnswers({
      [LIST]: { code: 128, stderr: "fatal: not a git repository" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "audit"),
    ).resolves.toEqual([
      expect.stringContaining(
        "git could not list the environment overlays at HEAD",
      ),
    ]);
  });

  it("still refuses a link to a missing file in audit mode, naming it", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/gone.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/gone.md": {
        code: 128,
        stderr: "fatal: path 'docs/gone.md' does not exist in 'HEAD'",
      },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "audit"),
    ).rejects.toThrow("docs/gone.md: no such file at HEAD");
  });
});

describe("referencesGate names every missing link, and says how to fix a link to a page", () => {
  it("says to use the full GitHub URL for a link to a page that is not a file", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["../pull/12"]);
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow("use its full GitHub URL");
  });

  it("names every missing link in one refusal", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/a.md", "docs/b.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/a.md": {
        code: 128,
        stderr: "fatal: path 'docs/a.md' does not exist in 'HEAD'",
      },
      "cat-file -e HEAD:docs/b.md": {
        code: 128,
        stderr: "fatal: path 'docs/b.md' does not exist in 'HEAD'",
      },
    });
    const refusal = referencesGate({ run }, "/repo", BODY, "enforce");
    await expect(refusal).rejects.toThrow("docs/a.md: no such file at HEAD");
    await expect(refusal).rejects.toThrow("docs/b.md: no such file at HEAD");
  });
});

describe("referencesGate names every missing path and flag in one refusal", () => {
  it("names the missing link and the undeclared flag together", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/gone.md"]);
    vi.mocked(flagNamesOf).mockReturnValue(["loop-missing"]);
    gitAnswers({
      "cat-file -e HEAD:docs/gone.md": {
        code: 128,
        stderr: "fatal: path 'docs/gone.md' does not exist in 'HEAD'",
      },
      [LIST]: { stdout: LISTING },
      [SHOW]: { stdout: "{}" },
      [DIFF]: { stdout: "" },
    });
    const refusal = referencesGate({ run }, "/repo", BODY, "enforce");
    await expect(refusal).rejects.toThrow("docs/gone.md: no such file at HEAD");
    await expect(refusal).rejects.toThrow("`loop-missing`");
  });
});

describe("referencesGate says how to fix a git failure while it reads HEAD", () => {
  it("names the overlay listing that failed and how to fix it", async () => {
    vi.mocked(flagNamesOf).mockReturnValue(["loop-scorecard"]);
    gitAnswers({
      [LIST]: { code: 128, stderr: "fatal: not a git repository" },
    });
    await expect(
      referencesGate({ run }, "/repo", BODY, "enforce"),
    ).rejects.toThrow(
      "git could not list the environment overlays at HEAD: fatal: not a git repository. Fix that git error, then rerun `harness pr open`.",
    );
  });
});
