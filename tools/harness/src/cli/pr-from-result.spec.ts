import { expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { fromResultCommand, type FromResultPorts } from "./pr-from-result.js";
import { sumOf } from "./pr-from-result-sum.js";

vi.mock("./pr-from-result-flag.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pr-from-result-flag.js")>()),
  requireFromResultFlag: vi.fn(async () => undefined),
}));

const BASE = "4bee0b200f93f911e2d812d923476c4a3845a0cf";

const ports = (): FromResultPorts => ({
  repo: vi.fn(async () => "corekraft/kore"),
  openRun: vi.fn(async () => 0),
});

const RESULT_JSON = JSON.stringify({
  ticket: 1,
  base: BASE,
  digest: sumOf(1, BASE, [{ path: "docs/a.md", content: Buffer.alloc(0) }]),
  files: [{ path: "docs/a.md", mode: "100644", content: "" }],
});

it("declares the result operand, the digest option and the sandbox run option", () => {
  const command = fromResultCommand(ports());
  expect(command.operand).toBe("result");
  expect(command.options).toEqual({
    digest: "string",
    "sandbox-run": "string",
  });
});

it("summarises the steps of the command, and says nothing about writing evidence", () => {
  const command = fromResultCommand(ports());
  expect(command.summary).toContain("opens the pull request");
  expect(command.summary).not.toMatch(/evidence/iu);
});

it("refuses a command with no sandbox run name, in one sentence, before it reads the result", async () => {
  const { context, err } = fakeContext({ operand: "/inputs/one.json" });
  expect(await fromResultCommand(ports()).run(context)).toBe(1);
  expect(err()).toMatch(
    /^The option --sandbox-run is missing, so nothing was read or changed; .*\.\n$/u,
  );
});

it("prints a missing result file as a refusal in one sentence and exits 1", async () => {
  const { context, err } = fakeContext({
    operand: undefined,
    options: { "sandbox-run": "run-1-a" },
  });
  expect(await fromResultCommand(ports()).run(context)).toBe(1);
  expect(err()).toBe(
    "Missing the result file, so nothing was read; pass the path of a result.json file as the operand, then rerun.\n",
  );
});

it("rethrows an error that is not a refusal, so a bug is not reported as a refusal", async () => {
  const { context } = fakeContext({
    operand: "/inputs/one.json",
    options: { "sandbox-run": "run-1-a" },
  });
  const readFile = vi.fn(async () => RESULT_JSON);
  Object.assign(context.deps, {
    fs: { readFile } as unknown as FileSystem,
  });
  const failing = ports();
  failing.repo = vi.fn(async () => {
    throw new Error("boom");
  });
  await expect(fromResultCommand(failing).run(context)).rejects.toThrow("boom");
});
