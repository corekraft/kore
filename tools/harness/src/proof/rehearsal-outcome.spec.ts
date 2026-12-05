import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { recordVerdict, type VerdictInput } from "./rehearsal-outcome.js";
import { buildRehearsalRecord } from "./rehearsal-record.js";
import {
  compareRenders,
  renderVariance,
  type RenderComparison,
  type RenderVariance,
} from "./render-compare.js";

vi.mock("./render-compare.js", () => ({
  compareRenders: vi.fn(),
  renderVariance: vi.fn(),
}));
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
const VARIANCE: RenderVariance = { differences: [], fields: [] };
const IDENTICAL: RenderComparison = {
  identical: true,
  mainIdentical: true,
  differences: [],
  mainDifferences: [],
  leftOut: [],
};
const APP = { kind: "ConfigMap", namespace: "kore", name: "app" };
const WEB = { kind: "Service", namespace: "kore", name: "web" };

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
    mainAgain: "MAIN AGAIN\n",
    on: { ok: true as const, text: "ON\n" },
    at: AT,
    ...overrides,
  };
}

function arrange(comparison: RenderComparison = IDENTICAL) {
  vi.mocked(renderVariance).mockReturnValue(VARIANCE);
  vi.mocked(compareRenders).mockReturnValue(comparison);
}

describe("recordVerdict: a passing rehearsal", () => {
  it("writes the record once, at the path tied to the head SHA, and passes when every part does", async () => {
    arrange();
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

  it("compares the flag-off render with main's, never the flag-on one, and with the variance of the two renders of main", async () => {
    arrange();
    const { fs } = fsFor();
    await recordVerdict(fs, ROOT, verdictInput());

    expect(renderVariance).toHaveBeenCalledWith("MAIN\n", "MAIN AGAIN\n");
    expect(compareRenders).toHaveBeenCalledWith("OFF\n", "MAIN\n", VARIANCE);
  });
});

describe("recordVerdict: a failing rehearsal", () => {
  it("names a failed test and a flag-off difference by object and kind, and fails", async () => {
    arrange({
      ...IDENTICAL,
      identical: false,
      differences: [
        { object: { ...WEB, namespace: "" }, path: null, change: "added" },
      ],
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
      "flag-off render differs from main: Service web is added",
    ]);
  });

  it("names the field path of a flag-off difference, and never a value", async () => {
    arrange({
      ...IDENTICAL,
      identical: false,
      differences: [{ object: APP, path: "/spec/replicas", change: "changed" }],
    });
    const { fs } = fsFor();
    const verdict = await recordVerdict(fs, ROOT, verdictInput());

    expect(verdict.failures).toEqual([
      "flag-off render differs from main: ConfigMap kore/app at /spec/replicas is changed",
    ]);
  });

  it("names a text difference outside the field values, and fails", async () => {
    arrange({
      ...IDENTICAL,
      identical: false,
      differences: [{ object: APP, path: null, change: "text" }],
    });
    const { fs } = fsFor();
    const verdict = await recordVerdict(fs, ROOT, verdictInput());

    expect(verdict.failures).toEqual([
      "flag-off render differs from main: ConfigMap kore/app differs outside its field values",
    ]);
  });

  it("names a difference between the two renders of main, and fails even when the flag-off render matches", async () => {
    arrange({
      ...IDENTICAL,
      mainIdentical: false,
      mainDifferences: [{ object: WEB, path: "/spec/args", change: "resized" }],
    });
    const { fs } = fsFor();
    const verdict = await recordVerdict(fs, ROOT, verdictInput());

    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toEqual([
      "the two renders of main differ: Service kore/web at /spec/args is resized",
    ]);
  });
});

describe("recordVerdict: the flag-on render", () => {
  it("names a flag-on render that failed, and still records it", async () => {
    arrange();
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
