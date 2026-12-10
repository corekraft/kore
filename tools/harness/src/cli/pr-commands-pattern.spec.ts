import { beforeEach, describe, expect, it, vi } from "vitest";
import { patternCheckOf, renderPrBody, type PrBody } from "../judge/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { upstreamGateMode } from "./judge-modes.js";
import { openedBody } from "./pr-author-marker.js";
import { prOpenRun } from "./pr-commands.js";
import { reportOpened } from "./pr-open-report.js";
import { fixture, REQUIRED, refusedWith } from "./pr-open-support.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeError extends Error {},
  NONE: "none",
  patternCheckOf: vi.fn(),
  renderPrBody: vi.fn<(input: unknown) => PrBody>(),
}));
vi.mock("./judge-modes.js", () => ({
  upstreamGateMode: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn<(context: unknown, error: unknown) => number>(),
  repoOf: vi.fn<(context: unknown) => Promise<string>>(),
}));
vi.mock("./pr-author-marker.js", () => ({
  openedBody: vi.fn(),
}));
vi.mock("./pr-open-report.js", () => ({
  reportOpened: vi.fn(),
}));

const FEATURE_FLAGGED = { ...REQUIRED, pattern: "feature-flagged" };
const MISMATCH =
  "feature-flagged, but the diff adds no flag that is off in an environment overlay";

beforeEach(() => {
  vi.mocked(patternCheckOf).mockReset();
  vi.mocked(patternCheckOf).mockResolvedValue({ status: "passes" });
  vi.mocked(upstreamGateMode).mockReset();
  vi.mocked(upstreamGateMode).mockResolvedValue("audit");
  vi.mocked(renderPrBody).mockReset();
  vi.mocked(renderPrBody).mockReturnValue({ body: "RENDERED\n", warnings: [] });
  vi.mocked(openedBody).mockReset();
  vi.mocked(openedBody).mockImplementation((_context, body) =>
    Promise.resolve(`SIGNED\n${body}`),
  );
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(reportOpened).mockReset();
});

describe("harness pr open refuses a diff that fails the pattern-match check before gh runs", () => {
  it("refuses a feature-flagged diff with no flag that is off, creating no PR", async () => {
    const f = fixture(FEATURE_FLAGGED);
    vi.mocked(patternCheckOf).mockResolvedValue({
      status: "fails",
      reason: MISMATCH,
    });
    expect(await prOpenRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      f.context,
      refusedWith(`pattern mismatch: ${MISMATCH}.`),
    );
    expect(f.run).not.toHaveBeenCalled();
  });

  it("checks the declared pattern at the repository root before gh runs", async () => {
    const f = fixture(FEATURE_FLAGGED);
    await prOpenRun(f.context);
    expect(patternCheckOf).toHaveBeenCalledWith(
      expect.objectContaining({
        root: "/repo",
        repo: "corekraft/kore",
        pattern: "feature-flagged",
      }),
    );
  });

  it("opens a feature-flagged diff the check passes, as before", async () => {
    const f = fixture(FEATURE_FLAGGED);
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["pr", "create"]),
      { cwd: "/repo" },
    );
  });

  it("refuses the same mismatch under --dry-run, printing no body and creating nothing", async () => {
    const f = fixture({ ...FEATURE_FLAGGED, "dry-run": true });
    vi.mocked(patternCheckOf).mockResolvedValue({
      status: "fails",
      reason: MISMATCH,
    });
    expect(await prOpenRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      f.context,
      refusedWith(`pattern mismatch: ${MISMATCH}.`),
    );
    expect(f.stdout).not.toHaveBeenCalled();
    expect(f.run).not.toHaveBeenCalled();
  });

  it("prints the check's result on stderr under --dry-run, and creates nothing", async () => {
    const f = fixture({ ...FEATURE_FLAGGED, "dry-run": true });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.stderr).toHaveBeenCalledWith(
      "pattern check: the diff passes feature-flagged\n",
    );
    expect(f.stdout).toHaveBeenCalledWith("SIGNED\nRENDERED\n");
    expect(f.run).not.toHaveBeenCalled();
  });

  it("leaves a no-behaviour-change diff to the judge, reading no guardrail inventory", async () => {
    const f = fixture(REQUIRED);
    vi.mocked(patternCheckOf).mockResolvedValue({ status: "unchecked" });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(upstreamGateMode).not.toHaveBeenCalled();
    expect(f.run).toHaveBeenCalled();
  });
});
