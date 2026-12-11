import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeWriters,
  JudgeError,
  readChangeCommits,
  type ChangeCommit,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { mayChangeTheLoop } from "./judge-self-change.js";
import { trailerWarnings } from "./pr-open-trailers.js";
import { fixture, URL } from "./pr-open-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  changeWriters: vi.fn(),
  readChangeCommits: vi.fn(),
}));

vi.mock("./judge-self-change.js", () => ({
  mayChangeTheLoop: vi.fn<() => Promise<boolean>>(),
}));

vi.mock("./pr-open-next.js", () => ({
  prOf: vi.fn((url: string) =>
    url.includes("/pull/") ? { repo: "corekraft/kore", pr: 9 } : undefined,
  ),
}));

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  bundleMainRoot: vi.fn(() => Promise.resolve("/main")),
}));

const LOOP_PATH = "tools/harness/src/judge/precheck.ts";
const PLAIN_PATH = "tools/harness/src/cli/pr-open-report.ts";
const PLAIN_PATTERN = "no-behaviour-change";
const COMMIT: ChangeCommit = {
  sha: "1234abcd".padEnd(40, "0"),
  parents: 1,
  message: "Fix the probe",
};
const UNNAMED =
  "commit 1234abcd names no known model in a Co-Authored-By trailer, so its writer cannot be counted; add the trailer that names the model that wrote it, then push.";

function filesOn(...paths: string[]): string {
  return paths.map((path) => `${path}\n`).join("");
}

function contextWith(
  files: string,
  pattern = PLAIN_PATTERN,
  idea?: string,
): CommandContext {
  const f = fixture({ pattern, ...(idea === undefined ? {} : { idea }) });
  f.run.mockResolvedValueOnce({ code: 0, stdout: files, stderr: "" });
  return f.context;
}

beforeEach(() => {
  vi.mocked(readChangeCommits).mockReset();
  vi.mocked(readChangeCommits).mockResolvedValue([COMMIT]);
  vi.mocked(changeWriters).mockReset();
  vi.mocked(changeWriters).mockReturnValue({ unknown: UNNAMED });
  vi.mocked(mayChangeTheLoop).mockReset();
  vi.mocked(mayChangeTheLoop).mockResolvedValue(false);
});

describe("pr open warns on a loop change that has a commit with no Claude trailer", () => {
  it("warns, naming the commit, and returns the warning instead of refusing", async () => {
    const warnings = await trailerWarnings(
      contextWith(filesOn(LOOP_PATH)),
      URL,
    );
    expect(warnings).toEqual([
      expect.stringContaining("loop change") as unknown,
    ]);
    expect(warnings[0]).toContain(UNNAMED);
  });

  it("stays silent when every commit names the model that wrote it", async () => {
    vi.mocked(changeWriters).mockReturnValue({ models: ["claude-haiku-5-5"] });
    expect(await trailerWarnings(contextWith(filesOn(LOOP_PATH)), URL)).toEqual(
      [],
    );
  });

  it("reads no commits for a change that is not a loop change", async () => {
    expect(
      await trailerWarnings(contextWith(filesOn(PLAIN_PATH)), URL),
    ).toEqual([]);
    expect(readChangeCommits).not.toHaveBeenCalled();
  });

  it("treats the activation pattern as a loop change outside the judge", async () => {
    await trailerWarnings(contextWith(filesOn(PLAIN_PATH), "activation"), URL);
    expect(readChangeCommits).toHaveBeenCalled();
  });

  it("warns, and does not refuse, when the commits cannot be read", async () => {
    vi.mocked(readChangeCommits).mockRejectedValue(
      new JudgeError("gh api failed for PR #9: HTTP 404."),
    );
    expect(await trailerWarnings(contextWith(filesOn(LOOP_PATH)), URL)).toEqual(
      [expect.stringContaining("HTTP 404") as unknown],
    );
  });

  it("warns, and reads no commits, when the changed files cannot be read", async () => {
    const f = fixture({ pattern: PLAIN_PATTERN });
    f.run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "no PR" });
    expect(await trailerWarnings(f.context, URL)).toEqual([
      expect.stringContaining(
        "whether this pull request is a loop change was not checked: gh api failed",
      ) as unknown,
    ]);
    expect(readChangeCommits).not.toHaveBeenCalled();
  });
});

describe("pr open warns on a harness idea, as the judge counts it", () => {
  it("warns for a harness idea whose change lies outside the judge, as the judge counts it", async () => {
    vi.mocked(mayChangeTheLoop).mockResolvedValue(true);
    const warnings = await trailerWarnings(
      contextWith(filesOn(PLAIN_PATH), PLAIN_PATTERN, "3001"),
      URL,
    );
    expect(warnings).toEqual([expect.stringContaining(UNNAMED) as unknown]);
    expect(mayChangeTheLoop).toHaveBeenCalledWith(
      expect.anything(),
      "/main",
      "3001",
    );
  });

  it("reads a file renamed out of the judge's folder as a loop change, through each file's old path", async () => {
    const f = fixture({ pattern: PLAIN_PATTERN });
    f.run.mockResolvedValueOnce({
      code: 0,
      stdout: filesOn(PLAIN_PATH, LOOP_PATH),
      stderr: "",
    });
    await trailerWarnings(f.context, URL);
    expect(f.run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        expect.stringContaining("previous_filename") as unknown,
      ]),
      expect.anything(),
    );
    expect(readChangeCommits).toHaveBeenCalled();
  });
});

describe("pr open stays silent for a change that is not a loop change", () => {
  it("stays silent for an idea that the judge does not count and changes no judge file", async () => {
    vi.mocked(mayChangeTheLoop).mockResolvedValue(false);
    expect(
      await trailerWarnings(
        contextWith(filesOn(PLAIN_PATH), PLAIN_PATTERN, "3002"),
        URL,
      ),
    ).toEqual([]);
    expect(readChangeCommits).not.toHaveBeenCalled();
  });

  it("reads nothing for a URL that names no pull request", async () => {
    const f = fixture({ pattern: PLAIN_PATTERN });
    expect(
      await trailerWarnings(f.context, "https://example.com/not-a-pr"),
    ).toEqual([]);
    expect(f.run).not.toHaveBeenCalled();
  });
});
