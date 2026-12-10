import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailError, GuardrailPromote } from "../guardrail/index.js";
import { localFlagOn } from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { promote } from "./guardrail-promote-commands.js";
import { repoOf } from "./judge-shared.js";
import {
  promotePorts,
  readScan,
  refuseUnderOwnerStop,
} from "./guardrail-promote-ports.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class extends Error {},
  GuardrailPromote: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({ IdeaError: class extends Error {} }));
vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  localFlagOn: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./guardrail-promote-ports.js", () => ({
  promotePorts: vi.fn(),
  readScan: vi.fn(),
  refuseUnderOwnerStop: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

const FLAGS = {
  idea: "224",
  scan: "scan.json",
  "false-positives": "0",
};
const stdout = vi.fn();
const stderr = vi.fn();
const doPromote = vi.fn();

const invoke = (options: Record<string, string> = FLAGS) =>
  promote.run(
    contextWith({ stdout, stderr, fs: {} }, options, false, "bare-glob"),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(repoOf).mockResolvedValue("o/r");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(promotePorts).mockResolvedValue({} as never);
  vi.mocked(readScan).mockResolvedValue({});
  vi.mocked(GuardrailPromote).mockImplementation(function () {
    return { promote: doPromote } as unknown as GuardrailPromote;
  });
  doPromote.mockResolvedValue({
    rule: "bare-glob",
    idea: "0224",
    promoted: true,
  });
});

describe("harness guardrail promote", () => {
  it("promotes from the scan report", async () => {
    expect(await invoke()).toBe(0);

    expect(localFlagOn).toHaveBeenCalledWith(
      expect.anything(),
      "/main",
      "loop-self-change",
    );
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
    vi.mocked(localFlagOn).mockResolvedValue(false);

    expect(await invoke()).toBe(1);

    expect(GuardrailPromote).not.toHaveBeenCalled();
    expect(promotePorts).not.toHaveBeenCalled();
    expect(stderr.mock.calls[0]?.[0]).toContain("loop-self-change");
  });

  it("changes nothing under the owner's hold all", async () => {
    vi.mocked(refuseUnderOwnerStop).mockRejectedValue(
      new GuardrailError("hold all stands"),
    );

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
