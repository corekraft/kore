import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { prOpenRun } from "./pr-commands.js";
import { fixture, REQUIRED, URL, WRITER_ENV } from "./pr-open-support.js";

vi.mock("./judge-shared.js", () => ({
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
}));
vi.mock("./pr-link.js", () => ({
  linkPullRequest: vi.fn<() => Promise<string | undefined>>(),
}));
vi.mock("./pr-open-evidence.js", () => ({
  evidenceAfterOpen: vi.fn<() => Promise<string[]>>(),
}));

beforeEach(() => {
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(evidenceAfterOpen).mockReset();
  vi.mocked(evidenceAfterOpen).mockResolvedValue([]);
});

describe("harness pr open runs pr evidence for the PR after gh opens it", () => {
  it("runs evidence with the --run commands after the PR is created", async () => {
    const f = fixture(REQUIRED, false, WRITER_ENV, {
      run: ["npm test", "npm run lint"],
    });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(evidenceAfterOpen).toHaveBeenCalledWith(f.context, URL, [
      "npm test",
      "npm run lint",
    ]);
    const created = f.run.mock.invocationCallOrder[0] ?? 0;
    const evidenced =
      vi.mocked(evidenceAfterOpen).mock.invocationCallOrder[0] ?? 0;
    expect(evidenced).toBeGreaterThan(created);
  });

  it("passes no commands when none were given, so pr evidence names the missing --run", async () => {
    const f = fixture(REQUIRED);
    await prOpenRun(f.context);
    expect(evidenceAfterOpen).toHaveBeenCalledWith(f.context, URL, []);
  });

  it("prints each evidence warning on stderr, keeps the URL on stdout, and still exits 0", async () => {
    const f = fixture(REQUIRED, false, WRITER_ENV, { run: ["npm test"] });
    vi.mocked(evidenceAfterOpen).mockResolvedValue([
      "pr evidence did not write the Evidence section: refused",
    ]);
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.stderr).toHaveBeenCalledWith(
      "warning: pr evidence did not write the Evidence section: refused\n",
    );
    expect(f.stdout).toHaveBeenCalledWith(`${URL}\n`);
    expect(failed).not.toHaveBeenCalled();
  });

  it("reports an evidence warning in the JSON warnings too", async () => {
    const f = fixture(REQUIRED, true, WRITER_ENV, { run: ["npm test"] });
    vi.mocked(evidenceAfterOpen).mockResolvedValue(["one failed"]);
    await prOpenRun(f.context);
    expect(f.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ url: URL, warnings: ["one failed"] })}\n`,
    );
  });

  it("runs no evidence on a dry run", async () => {
    const f = fixture({ ...REQUIRED, "dry-run": true }, false, WRITER_ENV, {
      run: ["npm test"],
    });
    await prOpenRun(f.context);
    expect(evidenceAfterOpen).not.toHaveBeenCalled();
  });

  it("runs no evidence when gh refuses the PR", async () => {
    const f = fixture(REQUIRED, false, WRITER_ENV, { run: ["npm test"] });
    f.run.mockResolvedValue({ code: 1, stdout: "", stderr: "no auth" });
    await prOpenRun(f.context);
    expect(evidenceAfterOpen).not.toHaveBeenCalled();
  });
});
