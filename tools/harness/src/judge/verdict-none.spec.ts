import { beforeEach, describe, expect, it, vi } from "vitest";
import { assess } from "./verdict.js";
import { file } from "./tooling.fixtures.js";
import { isFixTitle } from "./none-evidence.js";

vi.mock("./hints.js", () => ({ clusterFacing: () => false }));
vi.mock("./none-evidence.js", () => ({ isFixTitle: vi.fn() }));

beforeEach(() => {
  vi.mocked(isFixTitle).mockReturnValue(true);
});

const FIX = "no safety pattern declared; revertable fix proven by its test";

const BUG_FIX = {
  ref: "corekraft/kore#3431",
  own: true,
  labels: ["bug"],
};

const proven = {
  flagsOutsideLocal: [],
  charterPaths: [],
  clusterFacing: false,
  testChanged: true,
  provenAtBase: true,
  externalPaths: [],
  addedSourceFiles: [],
  uncheckedFiles: [],
  unreadableOverlays: [],
  title: "fix(harness): stop the declaration gate",
  closedIssues: [BUG_FIX],
};

const fixFiles = [file("tools/harness/src/judge/declaration.ts")];

const judge = (overrides: Record<string, unknown>) =>
  assess("none", { ...proven, ...overrides }, fixFiles);

describe("assess none: a revertable fix proven by its test matches", () => {
  it("matches when a test change fails at the merge base and nothing else holds", () => {
    expect(judge({})).toMatchObject({
      patternMatches: true,
      clusterFacing: false,
      unverified: [FIX],
    });
    expect(judge({}).patternMismatch).toBeUndefined();
  });
});

describe("assess none: each condition that fails is named", () => {
  it("fails a flag the diff turns on outside local, naming the flag and environment", () => {
    expect(judge({ flagsOutsideLocal: ["event-push in vps"] })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff turns on event-push in vps, which is an activation: a flag on outside local needs a recorded outcome",
    });
  });

  it("fails a change to a charter file, naming the file", () => {
    expect(
      judge({ charterPaths: ["docs/decisions/0215-charter.md"] }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff changes the owner charter (ADR 0222 rule 5): docs/decisions/0215-charter.md",
    });
  });

  it("fails a cluster-facing change", () => {
    expect(judge({ clusterFacing: true })).toMatchObject({
      patternMatches: false,
      patternMismatch: "none, but the diff is cluster-facing",
    });
  });

  it("fails a change with no test change, since no test can prove it", () => {
    expect(judge({ testChanged: false })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff carries no test change that fails at the merge base",
    });
  });

  it("fails a test change that the evidence shows passing at the merge base", () => {
    expect(judge({ provenAtBase: false })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff carries no test change that fails at the merge base",
    });
  });

  it("fails a change that acts outside the repository, naming its path", () => {
    expect(
      judge({ externalPaths: [".github/workflows/ci.yml"] }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff acts outside the repository or cannot be reverted by git revert: .github/workflows/ci.yml",
    });
  });

  it("names every condition that fails in one mismatch", () => {
    const mismatch = assess(
      "none",
      {
        ...proven,
        clusterFacing: true,
        testChanged: false,
        provenAtBase: false,
      },
      fixFiles,
    ).patternMismatch;
    expect(mismatch).toContain("cluster-facing");
    expect(mismatch).toContain("no test change that fails at the merge base");
  });
});

const TITLE_FAIL = (title: string) =>
  `none, but the title "${title}" is not a fix title (type fix, no !)`;
const NO_OWN =
  "none, but the pull request closes no issue in its own repository";
const ADDED = (paths: string) =>
  `none, but the diff adds, copies or renames a file that is neither a test nor markdown outside the prompt paths: ${paths}. Declare a safety pattern that fits it, or take the file out of the change`;

describe("assess none: the title must be a fix title with no breaking-change marker", () => {
  it("fails a feat title, naming the title", () => {
    vi.mocked(isFixTitle).mockReturnValue(false);
    expect(judge({ title: "feat: add a flag" })).toMatchObject({
      patternMatches: false,
      patternMismatch: TITLE_FAIL("feat: add a flag"),
    });
  });

  it("fails a fix title with a breaking-change marker, naming the title", () => {
    vi.mocked(isFixTitle).mockReturnValue(false);
    expect(
      judge({ title: "fix(harness)!: drop the old parser" }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: TITLE_FAIL("fix(harness)!: drop the old parser"),
    });
  });

  it("refuses when the title cannot be read", () => {
    expect(judge({ title: undefined })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the pull request title could not be read. Check `gh auth status`, then rerun the precheck.",
    });
  });
});

describe("assess none: the pull request must close a bug issue in its own repository", () => {
  it("fails a pull request that closes no issue", () => {
    expect(judge({ closedIssues: [] })).toMatchObject({
      patternMatches: false,
      patternMismatch: NO_OWN,
    });
  });

  it("fails a pull request that closes only an issue in another repository", () => {
    expect(
      judge({
        closedIssues: [{ ref: "other/lib#7", own: false, labels: ["bug"] }],
      }),
    ).toMatchObject({ patternMatches: false, patternMismatch: NO_OWN });
  });

  it("fails a closed issue that does not carry label bug, naming the issue", () => {
    expect(
      judge({
        closedIssues: [
          BUG_FIX,
          { ref: "corekraft/kore#3461", own: true, labels: ["enhancement"] },
        ],
      }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but closed issue corekraft/kore#3461 does not carry label bug",
    });
  });

  it("refuses a closed issue whose labels cannot be read, naming the issue", () => {
    expect(
      judge({
        closedIssues: [
          { ...BUG_FIX, labels: undefined, cause: "gh issue view failed" },
        ],
      }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but closed issue corekraft/kore#3431 could not be read, so its labels are unknown: gh issue view failed",
    });
  });

  it("refuses when the issues the pull request closes cannot be read", () => {
    expect(judge({ closedIssues: undefined })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the issues it closes could not be read. Check `gh auth status`, then rerun the precheck.",
    });
  });

  it("passes a tooling-only diff that closes no bug issue", () => {
    expect(judge({ closedIssues: [], toolingOnly: true })).toMatchObject({
      patternMatches: true,
      unverified: [FIX],
    });
  });

  it("keeps the other none conditions for a tooling-only diff", () => {
    expect(
      judge({ closedIssues: [], toolingOnly: true, testChanged: false }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff carries no test change that fails at the merge base",
    });
  });
});

describe("assess none: an overlay outside local whose features cannot be read refuses", () => {
  it("refuses, naming the environment and how to fix its overlay", () => {
    expect(judge({ unreadableOverlays: ["vps"] })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the features of the vps overlay could not be read, so its flags are unknown. Check that infra/environments/vps/environment.yaml has a features map, then rerun the precheck",
    });
  });
});

describe("assess none: the diff may only change files that are tests, markdown or changed in place", () => {
  it("fails a diff that adds a source file, naming the file", () => {
    expect(
      judge({ addedSourceFiles: ["tools/harness/src/judge/new-gate.ts"] }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: ADDED("tools/harness/src/judge/new-gate.ts"),
    });
  });

  it("fails a rename out of .github, naming both paths", () => {
    expect(
      judge({ externalPaths: [".github/workflows/ci.yml -> docs/ci.md"] }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff acts outside the repository or cannot be reverted by git revert: .github/workflows/ci.yml -> docs/ci.md",
    });
  });

  it("names the title, the closed issues and the added file in one mismatch", () => {
    vi.mocked(isFixTitle).mockReturnValue(false);
    expect(
      judge({
        title: "feat: x",
        closedIssues: [],
        addedSourceFiles: ["a.ts"],
      }).patternMismatch,
    ).toBe(
      'none, but the title "feat: x" is not a fix title (type fix, no !); the pull request closes no issue in its own repository; the diff adds, copies or renames a file that is neither a test nor markdown outside the prompt paths: a.ts. Declare a safety pattern that fits it, or take the file out of the change',
    );
  });

  it("matches a fix whose title, closed bug issue and files all hold, with the none unverified line", () => {
    expect(judge({ addedSourceFiles: [] })).toMatchObject({
      patternMatches: true,
      unverified: [FIX],
    });
  });
});

const TOOLING_DIFF = {
  title: "feat(harness): add an option",
  toolingOnly: true,
  closedIssues: [],
  uncheckedFiles: ["tools/harness/src/cli/flag-app-help.fixture.txt"],
  addedSourceFiles: ["tools/harness/src/cli/new.fixture.txt"],
};

describe("assess none: a tooling-only diff with a Reason is not held to the title, the closed issue or the file names", () => {
  it("matches a feat title with no closed issue, an unreadable .txt file and an added .txt file", () => {
    vi.mocked(isFixTitle).mockReturnValue(false);
    expect(judge(TOOLING_DIFF)).toMatchObject({
      patternMatches: true,
      unverified: [FIX],
    });
  });

  it("fails the same hints when the diff is not tooling-only, naming the title, the file and the added file", () => {
    vi.mocked(isFixTitle).mockReturnValue(false);
    const mismatch = judge({
      ...TOOLING_DIFF,
      toolingOnly: false,
    }).patternMismatch;
    expect(mismatch).toContain(TITLE_FAIL("feat(harness): add an option"));
    expect(mismatch).toContain(
      "the diff changes a file that the none rule cannot read: tools/harness/src/cli/flag-app-help.fixture.txt.",
    );
    expect(mismatch).toContain(
      "the diff adds, copies or renames a file that is neither a test nor markdown outside the prompt paths: tools/harness/src/cli/new.fixture.txt. Declare a safety pattern that fits it, or take the file out of the change",
    );
  });
});
