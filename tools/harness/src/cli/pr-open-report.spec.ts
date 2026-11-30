import { beforeEach, describe, expect, it, vi } from "vitest";
import { linkPullRequest } from "./pr-link.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { reportOpened } from "./pr-open-report.js";
import { fixture, URL, WRITER_ENV } from "./pr-open-support.js";

vi.mock("./pr-link.js", () => ({
  linkPullRequest: vi.fn<() => Promise<string | undefined>>(),
}));
vi.mock("./pr-open-evidence.js", () => ({
  evidenceAfterOpen: vi.fn<() => Promise<string[]>>(),
}));

beforeEach(() => {
  vi.mocked(linkPullRequest).mockReset();
  vi.mocked(linkPullRequest).mockResolvedValue(undefined);
  vi.mocked(evidenceAfterOpen).mockReset();
  vi.mocked(evidenceAfterOpen).mockResolvedValue([]);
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
      `${JSON.stringify({ url: URL, warnings: ["rendered", "one failed"] })}\n`,
    );
  });

  it("keeps a link warning out of the JSON warnings, as before", async () => {
    const f = fixture({}, true, WRITER_ENV);
    vi.mocked(linkPullRequest).mockResolvedValue("could not link");
    await reportOpened(f.context, URL, [], "abc", []);
    expect(f.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ url: URL, warnings: [] })}\n`,
    );
  });
});
