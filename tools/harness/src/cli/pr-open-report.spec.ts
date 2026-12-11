import { beforeEach, describe, expect, it, vi } from "vitest";
import { linkPullRequest } from "./pr-link.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { nextAfterOpen, type NextStep } from "./pr-open-next.js";
import { startReviewAtOpen } from "./pr-open-review.js";
import { reportOpened } from "./pr-open-report.js";
import { trailerWarnings } from "./pr-open-trailers.js";
import { fixture, URL, WRITER_ENV } from "./pr-open-support.js";

vi.mock("./pr-link.js", () => ({
  linkPullRequest: vi.fn<() => Promise<string | undefined>>(),
}));
vi.mock("./pr-open-trailers.js", () => ({
  trailerWarnings: vi.fn<() => Promise<string[]>>(),
}));
vi.mock("./pr-open-evidence.js", () => ({
  evidenceAfterOpen: vi.fn<() => Promise<string[]>>(),
}));

vi.mock("./pr-open-next.js", () => ({
  nextAfterOpen: vi.fn<() => Promise<NextStep>>(),
}));

vi.mock("./pr-open-review.js", () => ({
  startReviewAtOpen: vi.fn<() => Promise<string | undefined>>(),
}));

beforeEach(() => {
  vi.mocked(startReviewAtOpen).mockReset();
  vi.mocked(startReviewAtOpen).mockResolvedValue(undefined);
  vi.mocked(linkPullRequest).mockReset();
  vi.mocked(linkPullRequest).mockResolvedValue(undefined);
  vi.mocked(evidenceAfterOpen).mockReset();
  vi.mocked(evidenceAfterOpen).mockResolvedValue([]);
  vi.mocked(nextAfterOpen).mockReset();
  vi.mocked(nextAfterOpen).mockResolvedValue({});
  vi.mocked(trailerWarnings).mockReset();
  vi.mocked(trailerWarnings).mockResolvedValue([]);
});

describe("pr open warns on a loop change that has a commit with no Claude trailer", () => {
  const WARNING = "this loop change cannot be checked for its writers";

  it("prints each trailer warning on stderr and the URL alone on stdout, and never refuses", async () => {
    const f = fixture({}, false, WRITER_ENV);
    vi.mocked(trailerWarnings).mockResolvedValue([WARNING]);
    await reportOpened(f.context, URL, [], "none", []);
    expect(trailerWarnings).toHaveBeenCalledWith(f.context, URL);
    expect(f.stderr).toHaveBeenCalledWith(`warning: ${WARNING}\n`);
    expect(f.stdout).toHaveBeenCalledExactlyOnceWith(`${URL}\n`);
  });

  it("puts the trailer warning in the JSON warnings with the others", async () => {
    const f = fixture({}, true, WRITER_ENV);
    vi.mocked(trailerWarnings).mockResolvedValue([WARNING]);
    await reportOpened(f.context, URL, ["rendered"], "none", []);
    expect(f.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ url: URL, warnings: ["rendered", WARNING], next: null })}\n`,
    );
  });
});

describe("pr open's report links the PR, runs evidence, then prints the URL", () => {
  it("links the PR to its writer and idea before it runs evidence with the commands it was given", async () => {
    const f = fixture({}, false, WRITER_ENV);
    await reportOpened(f.context, URL, [], "abc", ["npm test"]);
    expect(linkPullRequest).toHaveBeenCalledWith(f.context.deps, URL, "abc");
    expect(evidenceAfterOpen).toHaveBeenCalledWith(f.context, URL, [
      "npm test",
    ]);
    const linked = vi.mocked(linkPullRequest).mock.invocationCallOrder[0] ?? 0;
    const evidenced =
      vi.mocked(evidenceAfterOpen).mock.invocationCallOrder[0] ?? 0;
    expect(evidenced).toBeGreaterThan(linked);
  });

  it("passes no commands to evidence when none were given", async () => {
    const f = fixture({}, false, WRITER_ENV);
    await reportOpened(f.context, URL, [], "none", []);
    expect(evidenceAfterOpen).toHaveBeenCalledWith(f.context, URL, []);
  });

  it("prints a link warning and each evidence warning on stderr, and the URL on stdout", async () => {
    const f = fixture({}, false, WRITER_ENV);
    vi.mocked(linkPullRequest).mockResolvedValue("could not link");
    vi.mocked(evidenceAfterOpen).mockResolvedValue([
      "one failed",
      "two failed",
    ]);
    await reportOpened(f.context, URL, [], "abc", ["npm test"]);
    expect(f.stderr).toHaveBeenNthCalledWith(1, "warning: could not link\n");
    expect(f.stderr).toHaveBeenNthCalledWith(2, "warning: one failed\n");
    expect(f.stderr).toHaveBeenNthCalledWith(3, "warning: two failed\n");
    expect(f.stdout).toHaveBeenCalledWith(`${URL}\n`);
  });

  it("reports the rendered and evidence warnings together in the JSON output", async () => {
    const f = fixture({}, true, WRITER_ENV);
    vi.mocked(evidenceAfterOpen).mockResolvedValue(["one failed"]);
    await reportOpened(f.context, URL, ["rendered"], "abc", ["npm test"]);
    expect(f.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ url: URL, warnings: ["rendered", "one failed"], next: null })}\n`,
    );
  });

  it("keeps a link warning out of the JSON warnings, as before", async () => {
    const f = fixture({}, true, WRITER_ENV);
    vi.mocked(linkPullRequest).mockResolvedValue("could not link");
    await reportOpened(f.context, URL, [], "abc", []);
    expect(f.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ url: URL, warnings: [], next: null })}\n`,
    );
  });
});

describe("pr open starts the review at open for the PR it opened (#2993)", () => {
  it("starts the review for the PR's URL before evidence runs, so it runs beside it", async () => {
    const f = fixture({}, false, WRITER_ENV);
    await reportOpened(f.context, URL, [], "none", []);
    expect(startReviewAtOpen).toHaveBeenCalledExactlyOnceWith(f.context, URL);
    const started =
      vi.mocked(startReviewAtOpen).mock.invocationCallOrder[0] ?? 0;
    const evidenced =
      vi.mocked(evidenceAfterOpen).mock.invocationCallOrder[0] ?? 0;
    expect(started).toBeLessThan(evidenced);
  });

  it("prints the reason a review did not start as a warning, still prints the URL and never fails", async () => {
    vi.mocked(startReviewAtOpen).mockResolvedValue(
      "the review of PR #9 did not start: boom. Start it with `harness review run 9`.",
    );
    const f = fixture({}, false, WRITER_ENV);
    await reportOpened(f.context, URL, [], "none", []);
    expect(f.stderr).toHaveBeenCalledWith(
      "warning: the review of PR #9 did not start: boom. Start it with `harness review run 9`.\n",
    );
    expect(f.stdout).toHaveBeenCalledWith(`${URL}\n`);
  });
});

describe("pr open prints the next pr evidence command for the profile", () => {
  const NEXT =
    "harness pr evidence 9 --run 'npm test' --diagram <file> --test '<command>'";

  it("prints the Next line on stderr, and the URL alone on stdout", async () => {
    const f = fixture({}, false, WRITER_ENV);
    vi.mocked(nextAfterOpen).mockResolvedValue({ command: NEXT });
    await reportOpened(f.context, URL, [], "none", ["npm test"]);
    expect(nextAfterOpen).toHaveBeenCalledWith(f.context, URL, ["npm test"]);
    expect(f.stderr).toHaveBeenCalledWith(`Next: ${NEXT}\n`);
    expect(f.stdout).toHaveBeenCalledExactlyOnceWith(`${URL}\n`);
  });

  it("puts the command in the next field of the JSON output, and prints no Next line", async () => {
    const f = fixture({}, true, WRITER_ENV);
    vi.mocked(nextAfterOpen).mockResolvedValue({ command: NEXT });
    await reportOpened(f.context, URL, [], "none", ["npm test"]);
    expect(f.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ url: URL, warnings: [], next: NEXT })}\n`,
    );
    expect(f.stderr).not.toHaveBeenCalled();
  });

  it("prints a warning in place of the Next line when the command cannot be named, and still prints the URL", async () => {
    const f = fixture({}, false, WRITER_ENV);
    vi.mocked(nextAfterOpen).mockResolvedValue({
      warning: "gh pr view failed",
    });
    await reportOpened(f.context, URL, [], "none", []);
    expect(f.stderr).toHaveBeenCalledWith("warning: gh pr view failed\n");
    expect(f.stderr).not.toHaveBeenCalledWith(expect.stringMatching(/^Next:/));
    expect(f.stdout).toHaveBeenCalledWith(`${URL}\n`);
  });
});
