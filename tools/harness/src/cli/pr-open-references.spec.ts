import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { linkPathsOf } from "./pr-open-links.js";
import { referencesGate } from "./pr-open-references.js";

vi.mock("./pr-open-links.js", () => ({
  linkPathsOf: vi.fn<typeof linkPathsOf>(),
}));

type Done = { code: number; stdout: string; stderr: string };
const OK: Done = { code: 0, stdout: "", stderr: "" };
const BODY = "Summary.\n";
const run = vi.fn<Runner["run"]>();

function gitAnswers(answers: Record<string, Partial<Done>>): void {
  run.mockImplementation((_command, args) => {
    const done = answers[args.join(" ")];
    return Promise.resolve({ ...OK, ...done });
  });
}

const MISSING = (path: string) => ({
  [`cat-file -e HEAD:${path}`]: {
    code: 128,
    stderr: `fatal: path '${path}' does not exist in 'HEAD'`,
  },
});

beforeEach(() => {
  run.mockReset();
  vi.mocked(linkPathsOf).mockReset();
  vi.mocked(linkPathsOf).mockReturnValue([]);
});

describe("referencesGate passes a body whose links all exist at HEAD", () => {
  it("accepts a body whose link files exist at HEAD", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/a.md"]);
    gitAnswers({ "cat-file -e HEAD:docs/a.md": OK });
    await expect(
      referencesGate({ run }, "/repo", BODY),
    ).resolves.toBeUndefined();
  });

  it("reads git for nothing when the body names no link", async () => {
    await referencesGate({ run }, "/repo", BODY);
    expect(run).not.toHaveBeenCalled();
  });

  it("accepts a link to the repository root without asking git", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["."]);
    await expect(
      referencesGate({ run }, "/repo", BODY),
    ).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("referencesGate refuses a link whose file HEAD does not have, naming it and the fix", () => {
  it("names the missing path and says how to fix it", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/decisions/gone.md"]);
    gitAnswers(MISSING("docs/decisions/gone.md"));
    await expect(referencesGate({ run }, "/repo", BODY)).rejects.toThrow(
      "docs/decisions/gone.md: no such file at HEAD. Fix the link to a file that exists, or remove it.",
    );
  });

  it("names a file in the working tree that is not committed, with the commit as the fix", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/new.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/new.md": {
        code: 128,
        stderr: "fatal: path 'docs/new.md' exists on disk, but not in 'HEAD'",
      },
    });
    await expect(referencesGate({ run }, "/repo", BODY)).rejects.toThrow(
      "docs/new.md: exists in the working tree but is not committed to HEAD. Commit the file, or remove the link.",
    );
  });

  it("refuses a link that climbs out of the repository, naming it, without asking git", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["../../docs/x.md"]);
    await expect(referencesGate({ run }, "/repo", BODY)).rejects.toThrow(
      "../../docs/x.md: points outside the repository",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("says to use the full GitHub URL for a link to a page that is not a file", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["../pull/12"]);
    await expect(referencesGate({ run }, "/repo", BODY)).rejects.toThrow(
      "use its full GitHub URL",
    );
  });

  it("names every missing link in one refusal", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/a.md", "docs/b.md"]);
    gitAnswers({ ...MISSING("docs/a.md"), ...MISSING("docs/b.md") });
    const refusal = referencesGate({ run }, "/repo", BODY);
    await expect(refusal).rejects.toThrow("docs/a.md: no such file at HEAD");
    await expect(refusal).rejects.toThrow("docs/b.md: no such file at HEAD");
  });
});

describe("referencesGate reports a git failure with git's message, not as a missing file", () => {
  it("throws git's message and names the path it could not check", async () => {
    vi.mocked(linkPathsOf).mockReturnValue(["docs/a.md"]);
    gitAnswers({
      "cat-file -e HEAD:docs/a.md": {
        code: 128,
        stderr: "fatal: not a git repository",
      },
    });
    await expect(referencesGate({ run }, "/repo", BODY)).rejects.toThrow(
      "git could not check docs/a.md at HEAD: fatal: not a git repository",
    );
  });
});
