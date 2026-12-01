import { beforeEach, expect, it, vi } from "vitest";
import { capabilityCheck } from "../capability/index.js";
import { run, type KbDeps } from "../kb/index.js";
import type { CliDeps, RunResult, Runner } from "../runtime/index.js";
import { kbCheck } from "./kb-check.js";

vi.mock("../capability/index.js");
vi.mock("../kb/index.js");
vi.mock("../adr/index.js");
vi.mock("../flag/index.js");
vi.mock("../skill/index.js");
vi.mock("../plan/index.js");

const ROOT = "/repo";
const git = vi.fn<Runner["run"]>();
const deps = {
  root: () => Promise.resolve(ROOT),
  runner: { run: git },
  fs: { readFile: vi.fn<(path: string) => Promise<string>>() },
  clock: {},
} as unknown as CliDeps;

const ok = (stdout = ""): RunResult => ({ code: 0, stdout, stderr: "" });

/** The deps kbCheck handed to the knowledge run, read from the call it made. */
const kbDepsOf = (): Required<KbDeps> => {
  const call = vi.mocked(run).mock.calls.at(0);
  if (call === undefined) {
    throw new Error("kbCheck did not start the knowledge run");
  }
  return call[1] as Required<KbDeps>;
};

beforeEach(() => {
  git.mockResolvedValue(ok());
  vi.mocked(run).mockResolvedValue(0);
});

it("hands the capability check the deps and the tree, and returns what it reports (#2282)", async () => {
  const result = {
    findings: [],
    lines: [
      "capability status could not read its evidence: gh issue view 12 failed",
    ],
    warnings: [],
  };
  vi.mocked(capabilityCheck).mockResolvedValue(result);
  git.mockImplementation((_command, args) =>
    Promise.resolve(args[0] === "ls-files" ? ok("a.md\0") : ok()),
  );
  await kbCheck(false, deps);

  expect(await kbDepsOf().capabilityProblems()).toEqual(result);
  expect(capabilityCheck).toHaveBeenCalledWith(
    deps,
    ROOT,
    expect.objectContaining({
      files: expect.any(Function),
      read: expect.any(Function),
    }),
  );
});
