import { describe, expect, it, vi } from "vitest";
import { postEdit, type FeedbackDeps } from "./feedback.js";

vi.mock("node:os", () => ({ tmpdir: vi.fn() }));
vi.mock("node:path", () => ({ join: vi.fn() }));
vi.mock("./feedback-tokens.js", () => ({
  readTokens: vi.fn(),
  tokenStateFile: vi.fn(),
}));
vi.mock("./feedback-split.js", () => ({
  compactionCapOf: vi.fn(),
  readSplit: vi.fn(),
  splitStateFile: vi.fn(),
}));
vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));
vi.mock("../runtime/index.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../runtime/index.js")>();
  return { CommandError: real.CommandError };
});

const ROOT = "/repo";
const KORE_TS = `${ROOT}/tools/kore/src/a.ts`;

function fakeChecks() {
  const run = vi.fn<FeedbackDeps["run"]>(() =>
    Promise.resolve({ status: 0, output: "" }),
  );
  const mark = vi.fn(() => Promise.resolve());
  const checks: FeedbackDeps = {
    root: ROOT,
    run,
    mark,
    isMarked: vi.fn(() => Promise.resolve(false)),
    clear: vi.fn(() => Promise.resolve()),
  };
  return { checks, run, mark };
}

describe("feedback post-edit comment check", () => {
  it("reports a comment written in a YAML file, before any tracked-file gate", async () => {
    const { checks, run, mark } = fakeChecks();
    const yaml = `${ROOT}/charts/app/values.yaml`;
    const report = '{"comments":[{"file":"charts/app/values.yaml","line":1}]}';
    run.mockResolvedValueOnce({ status: 1, output: report });
    const payload = { tool_name: "Write", tool_input: { file_path: yaml } };
    expect(await postEdit(payload, checks)).toEqual({
      code: 2,
      stderr: `${yaml} carries a comment. Code and config carry no comments; remove it.\n${report}\n`,
    });
    expect(run.mock.calls).toEqual([["mise", ["run", "lint:comments", yaml]]]);
    expect(mark.mock.calls).toEqual([]);
  });

  it("stops at a comment in a tracked source before oxlint or prettier run", async () => {
    const { checks, run } = fakeChecks();
    run.mockResolvedValueOnce({ status: 1, output: "found" });
    const payload = { tool_name: "Edit", tool_input: { file_path: KORE_TS } };
    expect(await postEdit(payload, checks)).toEqual({
      code: 2,
      stderr: `${KORE_TS} carries a comment. Code and config carry no comments; remove it.\nfound\n`,
    });
    expect(run.mock.calls).toEqual([
      ["mise", ["run", "lint:comments", KORE_TS]],
    ]);
  });

  it("runs nothing for tools other than Write and Edit, and no typecheck work for files outside the tracked sources", async () => {
    const { checks, run, mark } = fakeChecks();
    const bash = { tool_name: "Bash", tool_input: { file_path: KORE_TS } };
    const readme = {
      tool_name: "Edit",
      tool_input: { file_path: "/repo/R.md" },
    };
    expect(await postEdit(bash, checks)).toEqual({});
    expect(await postEdit(readme, checks)).toEqual({});
    expect(run.mock.calls).toEqual([
      ["mise", ["run", "lint:comments", "/repo/R.md"]],
    ]);
    expect(mark.mock.calls).toEqual([]);
  });
});
