import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import { MockLintError, mockFindings, mockLintOn } from "../hook/index.js";
import type { CliDeps, Runner } from "../runtime/index.js";
import { mockAudits } from "./pr-check-mocks.js";

vi.mock("../hook/index.js", () => ({
  MockLintError: class MockFault extends Error {},
  mockFindings: vi.fn(),
  mockLintOn: vi.fn(),
}));

const run = vi.fn<Runner["run"]>();
const deps = { runner: { run }, fs: {} } as unknown as CliDeps;
const audits = () => mockAudits(deps, "/repo", "head111");

beforeEach(() => {
  run.mockResolvedValue({ stdout: "", stderr: "", code: 0 });
  vi.mocked(mockLintOn).mockResolvedValue(true);
  vi.mocked(mockFindings).mockResolvedValue([
    { file: "a.spec.ts", line: 4, key: "unmocked b.ts", detail: "mock it" },
  ]);
});

describe("the pr check mock audit", () => {
  it("lists each new violation of the PR head against main, fetched first", async () => {
    expect(await audits()).toEqual([
      {
        item: "unit-spec-mock",
        file: "a.spec.ts",
        line: 4,
        detail: "unmocked b.ts: mock it",
        fix: "mock the dependency in the spec, since a unit test tests one unit alone",
      },
    ]);
    expect(run.mock.calls).toEqual([
      ["git", ["fetch", "--quiet", "origin", "main"], { cwd: "/repo" }],
    ]);
    expect(mockFindings).toHaveBeenCalledWith(deps, "/repo", {
      base: "origin/main",
      head: "head111",
    });
  });

  it("is silent, and lints nothing, while the flag is off", async () => {
    vi.mocked(mockLintOn).mockResolvedValue(false);
    expect(await audits()).toEqual([]);
    expect(mockFindings).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("is silent when the report names no head", async () => {
    expect(await mockAudits(deps, "/repo", undefined)).toEqual([]);
    expect(mockLintOn).not.toHaveBeenCalled();
  });

  it.each([new MockLintError("`tar` failed"), new FlagError("`tar` failed")])(
    "reports why it did not run, and does not fail the check",
    async (error) => {
      vi.mocked(mockFindings).mockRejectedValue(error);
      expect(await audits()).toEqual([
        {
          item: "unit-spec-mock",
          file: "the audit",
          detail: "did not run: `tar` failed",
          fix: "run harness hook unit-spec-mocks --base origin/main --head head111 --strict",
        },
      ]);
    },
  );

  it("reports a failed fetch of main, and lints nothing against a stale one", async () => {
    run.mockResolvedValue({ stdout: "", stderr: "no network\n", code: 128 });
    expect(await audits()).toEqual([
      expect.objectContaining({
        detail:
          "did not run: `git fetch origin main` failed: no network. Restore access to origin, then rerun",
      }),
    ]);
    expect(mockFindings).not.toHaveBeenCalled();
  });

  it("rethrows a fault it does not expect", async () => {
    vi.mocked(mockFindings).mockRejectedValue(new TypeError("bug"));
    await expect(audits()).rejects.toThrow("bug");
  });
});
