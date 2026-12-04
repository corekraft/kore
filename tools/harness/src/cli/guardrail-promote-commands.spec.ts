import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailPromote, parseInventory } from "../guardrail/index.js";
import { IdeaRepository } from "../idea/index.js";
import { loopSelfChangeOn } from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { promote } from "./guardrail-promote-commands.js";
import { repoOf } from "./judge-shared.js";
import { openLedger } from "./ledger-commands.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { ownerLogin } from "./poll-helpers.js";

vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class extends Error {},
  GuardrailPromote: vi.fn(),
  INVENTORY_PATH: ".claude/guardrails.yaml",
  denyList: vi.fn(),
  parseInventory: vi.fn(),
  settingsWithDeny: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({
  IdeaError: class extends Error {},
  IdeaRepository: vi.fn(),
}));
vi.mock("../judge/index.js", () => ({
  JudgeError: class extends Error {},
  loopSelfChangeOn: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

const FLAGS = {
  idea: "224",
  scan: "scan.json",
  "false-positives": "0",
};
const readFile = vi.fn();
const writeFile = vi.fn();
const stdout = vi.fn();
const stderr = vi.fn();
const run = vi.fn();
const doPromote = vi.fn();
const record = vi.fn();

const invoke = (options: Record<string, string> = FLAGS) =>
  promote.run(
    contextWith(
      {
        runner: { run },
        fs: { readFile, writeFile },
        clock: { now: () => new Date("2026-01-02T03:04:05.000Z") },
        root: () => Promise.resolve("/wt"),
        cwd: "/wt",
        env: {},
        stdout,
        stderr,
      },
      options,
      false,
      "bare-glob",
    ),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(loopSelfChangeOn).mockResolvedValue(true);
  vi.mocked(repoOf).mockResolvedValue("o/r");
  vi.mocked(ownerLogin).mockResolvedValue("owner");
  vi.mocked(ownerStopOf).mockResolvedValue({ stopped: false });
  const ledger = fakeLedger();
  ledger.ledger.record = record.mockResolvedValue({ ok: true });
  vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
  vi.mocked(IdeaRepository).mockImplementation(function () {
    return {
      get: () => Promise.resolve({ number: "0224", issue: "224" }),
    } as unknown as IdeaRepository;
  });
  vi.mocked(parseInventory).mockReturnValue({ guardrails: [] });
  vi.mocked(GuardrailPromote).mockImplementation(function () {
    return { promote: doPromote } as unknown as GuardrailPromote;
  });
  readFile.mockResolvedValue("{}");
  doPromote.mockResolvedValue({
    rule: "bare-glob",
    idea: "0224",
    promoted: true,
  });
});

describe("harness guardrail promote", () => {
  it("promotes from the scan report", async () => {
    expect(await invoke()).toBe(0);

    expect(loopSelfChangeOn).toHaveBeenCalledWith(expect.anything(), "/main");
    expect(doPromote).toHaveBeenCalledWith({
      rule: "bare-glob",
      scan: {},
      falsePositives: 0,
    });
    expect(stdout).toHaveBeenCalledWith(
      "bare-glob is now in enforce mode, on a clean audit window (idea 0224).\n",
    );
  });

  it("changes nothing while loop-self-change is off", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);

    expect(await invoke()).toBe(1);

    expect(GuardrailPromote).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
    expect(stderr.mock.calls[0]?.[0]).toContain("loop-self-change");
  });

  it("changes nothing under the owner's hold all", async () => {
    vi.mocked(ownerStopOf).mockResolvedValue({
      stopped: true,
      reason: "hold all stands",
    });

    expect(await invoke()).toBe(1);

    expect(GuardrailPromote).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith("hold all stands\n");
  });

  it("fails and says why when the window is not clean", async () => {
    doPromote.mockResolvedValue({ promoted: false, reason: "not clean" });

    expect(await invoke()).toBe(1);

    expect(stderr).toHaveBeenCalledWith("not clean\n");
  });

  it.each([
    ["a missing flag", { idea: "224" }],
    ["a bad count", { ...FLAGS, "false-positives": "x" }],
  ])("exits 2 on %s", async (_name, options) => {
    expect(await invoke(options)).toBe(2);
    expect(GuardrailPromote).not.toHaveBeenCalled();
  });

  it("refuses when the main checkout cannot be found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    expect(await invoke()).toBe(1);
    expect(GuardrailPromote).not.toHaveBeenCalled();
  });
});
