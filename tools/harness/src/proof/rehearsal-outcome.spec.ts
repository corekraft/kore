import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { recordVerdict, type VerdictInput } from "./rehearsal-outcome.js";
import { buildRehearsalRecord } from "./rehearsal-record.js";
import { compareRenders } from "./render-compare.js";

// Factory mocks: the comparison and the record are units of their own, so this spec runs only the verdict.
vi.mock("./render-compare.js", () => ({ compareRenders: vi.fn() }));
vi.mock("./rehearsal-record.js", () => ({
  buildRehearsalRecord: vi.fn((input: Record<string, unknown>) => ({
    flag: input["flag"],
    head: input["head"],
  })),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const ROOT = "/repo";
const RECORD = `${ROOT}/.kore/rehearsal/flag-x-0123456789ab.json`;
const AT = new Date("2026-11-29T10:00:00.000Z");
const PASS = { command: "t", code: 0, output: "" };

function fsFor() {
  const writeFile = vi.fn<FileSystem["writeFile"]>(() => Promise.resolve());
  return { fs: { writeFile }, writeFile };
}

function verdictInput(overrides: Partial<VerdictInput> = {}): VerdictInput {
  return {
    flag: "flag-x",
    head: HEAD,
    runs: [PASS],
    off: "OFF\n",
    main: "MAIN\n",
    on: { ok: true as const, text: "ON\n" },
    at: AT,
    ...overrides,
  };
}

describe("recordVerdict: a passing rehearsal", () => {
  it("writes the record once, at the path tied to the head SHA, and passes when every part does", async () => {
    vi.mocked(compareRenders).mockReturnValue({ identical: true });
    const { fs, writeFile } = fsFor();
    const verdict = await recordVerdict(fs, ROOT, verdictInput());

    expect(verdict.passed).toBe(true);
    expect(verdict.failures).toEqual([]);
    expect(verdict.path).toBe(RECORD);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(writeFile).toHaveBeenCalledWith(
      RECORD,
      expect.stringContaining(`"head": "${HEAD}"`),
    );
  });

  it("compares the flag-off render with main's, not the flag-on one", async () => {
    vi.mocked(compareRenders).mockReturnValue({ identical: true });
    const { fs } = fsFor();
    await recordVerdict(fs, ROOT, verdictInput());

    expect(compareRenders).toHaveBeenCalledWith("OFF\n", "MAIN\n");
  });
});

describe("recordVerdict: a failing rehearsal", () => {
  it("names a failed test and a flag-off render that differs, and fails", async () => {
    vi.mocked(compareRenders).mockReturnValue({
      identical: false,
      change: "added",
      object: { kind: "Service", namespace: "", name: "api" },
    });
    const { fs } = fsFor();
    const verdict = await recordVerdict(
      fs,
      ROOT,
      verdictInput({ runs: [{ command: "t", code: 2, output: "" }] }),
    );

    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toEqual([
      "test 1 failed: t exited 2",
      "flag-off render differs from main: Service api is added",
    ]);
  });

  it("names a flag-on render that failed, and still records it", async () => {
    vi.mocked(compareRenders).mockReturnValue({ identical: true });
    const { fs, writeFile } = fsFor();
    const verdict = await recordVerdict(
      fs,
      ROOT,
      verdictInput({ on: { ok: false, reason: "kore exited 1: boom" } }),
    );

    expect(verdict.failures).toEqual([
      "flag-on render failed: kore exited 1: boom",
    ]);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(buildRehearsalRecord).toHaveBeenCalledWith(
      expect.objectContaining({ onRenderOk: false }),
    );
  });
});
