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
vi.mock("./feedback-comments.js", () => ({
  commentFailure: vi.fn(
    (file: string, command: string, output: string) =>
      `FAILURE ${file} | ${command} | ${output}`,
  ),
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
  it("returns the comment failure for a YAML file, before any tracked-file gate", async () => {
    const { checks, run, mark } = fakeChecks();
    const yaml = `${ROOT}/charts/app/values.yaml`;
    run.mockResolvedValueOnce({ status: 1, output: "out" });
    const payload = { tool_name: "Write", tool_input: { file_path: yaml } };
    expect(await postEdit(payload, checks)).toEqual({
      code: 2,
      stderr: `FAILURE ${yaml} | mise run lint:comments charts/app/values.yaml | out\n`,
    });
    expect(run.mock.calls).toEqual([
      ["mise", ["run", "lint:comments", "charts/app/values.yaml"]],
    ]);
    expect(mark.mock.calls).toEqual([]);
  });

  it("stops at a failing comment check before oxlint or prettier run", async () => {
    const { checks, run } = fakeChecks();
    run.mockResolvedValueOnce({ status: 1, output: "out" });
    const payload = { tool_name: "Edit", tool_input: { file_path: KORE_TS } };
    expect((await postEdit(payload, checks)).code).toBe(2);
    expect(run.mock.calls).toEqual([
      ["mise", ["run", "lint:comments", "tools/kore/src/a.ts"]],
    ]);
  });

  it("checks comments in files outside the tracked sources, and nothing for other tools", async () => {
    const { checks, run, mark } = fakeChecks();
    const bash = { tool_name: "Bash", tool_input: { file_path: KORE_TS } };
    const readme = {
      tool_name: "Edit",
      tool_input: { file_path: "/repo/R.md" },
    };
    expect(await postEdit(bash, checks)).toEqual({});
    expect(await postEdit(readme, checks)).toEqual({});
    expect(run.mock.calls).toEqual([
      ["mise", ["run", "lint:comments", "R.md"]],
    ]);
    expect(mark.mock.calls).toEqual([]);
  });

  it("passes the repo-relative path so an exempt file is judged by its exemption", async () => {
    const { checks, run } = fakeChecks();
    const rego = `${ROOT}/infra/policies/opa/bundles/v1/policy.rego`;
    const payload = { tool_name: "Edit", tool_input: { file_path: rego } };
    expect(await postEdit(payload, checks)).toEqual({});
    expect(run.mock.calls).toEqual([
      [
        "mise",
        ["run", "lint:comments", "infra/policies/opa/bundles/v1/policy.rego"],
      ],
    ]);
  });
});
