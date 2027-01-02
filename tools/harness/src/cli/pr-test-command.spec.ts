import { beforeEach, describe, expect, it, vi } from "vitest";
import { runRelatedTests, type RelatedRun } from "../attached-results/index.js";
import type { CommandContext } from "../runtime/index.js";
import { prTestCommand } from "./pr-test-command.js";

vi.mock("../attached-results/index.js", () => ({
  runRelatedTests:
    vi.fn<(ports: unknown, base: string) => Promise<RelatedRun>>(),
}));

const COMMIT = "a".repeat(40);
const RECORD = `/repo/.kore/report/attached-result-${COMMIT}.json`;

const PASSED: RelatedRun = {
  result: "passed",
  commit: COMMIT,
  commands: ["mise run test-related tools/harness/src/attached-results/run.ts"],
  counts: { passed: 12, failed: 0, skipped: 0 },
  endCode: 0,
  record: RECORD,
  output: "      Tests  12 passed (12)",
};

const FAILED: RelatedRun = {
  ...PASSED,
  result: "failed",
  endCode: 1,
  counts: { passed: 3, failed: 1, skipped: 0 },
  output: "FAIL src/attached-results/run.spec.ts > refuses a head",
};

function contextWith(
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    json,
    options,
    deps: {
      runner: {},
      fs: {},
      root: () => Promise.resolve("/repo"),
      stdout,
      stderr,
    },
  } as unknown as CommandContext;
  return { context, stdout };
}

describe("harness pr test", () => {
  beforeEach(() => {
    vi.mocked(runRelatedTests).mockReset();
  });

  it("prints a passed result with its record and exits 0", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue(PASSED);
    const { context, stdout } = contextWith();

    const code = await prTestCommand.run(context);

    expect(code).toBe(0);
    expect(runRelatedTests).toHaveBeenCalledWith(
      expect.objectContaining({ root: "/repo" }),
      "main",
    );
    const text = stdout.mock.calls.map(([line]) => line).join("");
    expect(text).toContain("Attached result passed");
    expect(text).toContain(RECORD);
  });

  it("prints the end of the output of a failed run and exits 1", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue(FAILED);
    const { context, stdout } = contextWith();

    const code = await prTestCommand.run(context);

    expect(code).toBe(1);
    const text = stdout.mock.calls.map(([line]) => line).join("");
    expect(text).toContain("Attached result failed");
    expect(text).toContain("FAIL src/attached-results/run.spec.ts");
  });

  it("says that no test ran when the run ends with code 0 and passes none", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue({
      ...FAILED,
      endCode: 0,
      counts: { passed: 0, failed: 0, skipped: 0 },
      output: "",
    });
    const { context, stdout } = contextWith();

    const code = await prTestCommand.run(context);

    expect(code).toBe(1);
    const text = stdout.mock.calls.map(([line]) => line).join("");
    expect(text).toContain("No test ran");
    expect(text).toContain("Add or change a spec");
  });

  it("compares the change with the base that --base names", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue(PASSED);
    const { context } = contextWith({ base: "release" });

    await prTestCommand.run(context);

    expect(runRelatedTests).toHaveBeenCalledWith(expect.anything(), "release");
  });
});

describe("harness pr test --json", () => {
  beforeEach(() => {
    vi.mocked(runRelatedTests).mockReset();
  });

  it("prints the output of a failed run in the JSON object, so the agent sees the cause", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue(FAILED);
    const { context, stdout } = contextWith({}, true);

    const code = await prTestCommand.run(context);

    expect(code).toBe(1);
    const printed = JSON.parse(stdout.mock.calls[0]?.[0] ?? "{}");
    expect(printed).toMatchObject({
      result: "failed",
      commit: COMMIT,
      record: RECORD,
      output: FAILED.output,
    });
  });

  it("leaves the output out of the JSON object of a passed run", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue(PASSED);
    const { context, stdout } = contextWith({}, true);

    await prTestCommand.run(context);

    const printed = JSON.parse(stdout.mock.calls[0]?.[0] ?? "{}");
    expect(printed).not.toHaveProperty("output");
    expect(printed).not.toHaveProperty("hint");
  });

  it("puts the fix in a hint field of the JSON object when no test ran", async () => {
    vi.mocked(runRelatedTests).mockResolvedValue({
      ...FAILED,
      endCode: 0,
      counts: { passed: 0, failed: 0, skipped: 0 },
      output: "",
    });
    const { context, stdout } = contextWith({}, true);

    await prTestCommand.run(context);

    const printed = JSON.parse(stdout.mock.calls[0]?.[0] ?? "{}");
    expect(printed.hint).toContain("No test ran");
  });
});

describe("harness pr test help", () => {
  it("names the unit folders that the run counts, as the run names them", () => {
    const { when } = prTestCommand.help;

    expect(when).toContain("tools/harness/src");
    expect(when).toContain("tools/harness/tests");
    expect(when).toContain("tools/kore/src");
  });

  it("names the record file that the run writes under .kore/report", () => {
    const { detail } = prTestCommand.help.effects;

    expect(detail).toContain(".kore/report/attached-result-<commit>.json");
  });
});
