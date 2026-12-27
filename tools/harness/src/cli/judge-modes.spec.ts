import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailError, readInventory } from "../guardrail/index.js";
import {
  JudgeError,
  mergedResultGateOn,
  modesFrom,
  upstreamGateModeOf,
  type ItemModes,
} from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import {
  appFlagRefusalMode,
  checklistModes,
  precheckModes,
  upstreamGateMode,
} from "./judge-modes.js";

vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  readInventory: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  mergedResultGateOn: vi.fn(),
  modesFrom: vi.fn(),
  upstreamGateModeOf: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const MODES = {} as ItemModes;

const contextFor = (readFile = vi.fn().mockResolvedValue("text")) =>
  contextWith({ fs: { readFile } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(readInventory).mockResolvedValue({ guardrails: [] });
  vi.mocked(modesFrom).mockReturnValue(MODES);
  vi.mocked(upstreamGateModeOf).mockReturnValue("audit");
  vi.mocked(mergedResultGateOn).mockResolvedValue(false);
});

describe("checklistModes gives each checklist item the mode the main checkout's inventory names", () => {
  it("returns the modes read from the inventory of the main checkout", async () => {
    await expect(checklistModes(contextFor())).resolves.toEqual({
      ...MODES,
      "merged-result": "audit",
    });

    expect(readInventory).toHaveBeenCalledWith(expect.any(Function), "/main");
    expect(modesFrom).toHaveBeenCalledWith({ guardrails: [] });
  });

  it("gives the merged-result item audit mode while the judge-merged-result flag is off", async () => {
    vi.mocked(mergedResultGateOn).mockResolvedValue(false);

    await expect(checklistModes(contextFor())).resolves.toMatchObject({
      "merged-result": "audit",
    });
    expect(mergedResultGateOn).toHaveBeenCalledWith(expect.anything(), "/main");
  });

  it("gives the merged-result item enforce mode once the judge-merged-result flag is on", async () => {
    vi.mocked(mergedResultGateOn).mockResolvedValue(true);

    await expect(checklistModes(contextFor())).resolves.toMatchObject({
      "merged-result": "enforce",
    });
  });

  it("reads the inventory through the injected file system", async () => {
    const readFile = vi.fn().mockResolvedValue("text");

    await checklistModes(contextFor(readFile));
    const read = vi.mocked(readInventory).mock.calls[0]?.[0];
    await read?.("/main/guardrails.yaml");

    expect(readFile).toHaveBeenCalledWith("/main/guardrails.yaml");
  });

  it("names the bundle and reads no inventory when the main checkout cannot be found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    const attempt = checklistModes(contextFor());

    await expect(attempt).rejects.toBeInstanceOf(JudgeError);
    await expect(attempt).rejects.toThrow("Cannot find the main checkout");
    expect(readInventory).not.toHaveBeenCalled();
  });

  it("turns an inventory error into a judge error that says how to fix it", async () => {
    vi.mocked(readInventory).mockRejectedValue(new GuardrailError("bad row"));

    const attempt = checklistModes(contextFor());

    await expect(attempt).rejects.toBeInstanceOf(JudgeError);
    await expect(attempt).rejects.toThrow(
      "bad row The judge reads each checklist item's mode from the inventory; fix it, then rerun.",
    );
  });

  it("rethrows any other error unchanged", async () => {
    const failure = new Error("disk gone");
    vi.mocked(readInventory).mockRejectedValue(failure);

    await expect(checklistModes(contextFor())).rejects.toBe(failure);
  });
});

describe("appFlagRefusalMode gives the mode of the judge-app-flag-refusals row, audit when there is no checkout", () => {
  it("returns enforce only when the inventory names the row in enforce", async () => {
    vi.mocked(readInventory).mockResolvedValue({
      guardrails: [{ rule: "judge-app-flag-refusals", mode: "enforce" }],
    } as never);
    await expect(appFlagRefusalMode(contextFor())).resolves.toBe("enforce");
  });

  it("returns audit when there is no main checkout to read", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    await expect(appFlagRefusalMode(contextFor())).resolves.toBe("audit");
    expect(readInventory).not.toHaveBeenCalled();
  });
});

describe("precheckModes gives the upstream gate and the app flag refusal modes together", () => {
  it("returns both modes the inventory names", async () => {
    vi.mocked(upstreamGateModeOf).mockReturnValue("enforce");
    vi.mocked(readInventory).mockResolvedValue({
      guardrails: [{ rule: "judge-app-flag-refusals", mode: "enforce" }],
    } as never);
    await expect(precheckModes(contextFor())).resolves.toEqual({
      upstreamGate: "enforce",
      appFlagRefusals: "enforce",
    });
  });
});

describe("upstreamGateMode gives the mode the inventory's guardrails name, audit when there is no checkout", () => {
  it("returns the mode upstreamGateModeOf reads from the guardrails", async () => {
    vi.mocked(upstreamGateModeOf).mockReturnValue("enforce");

    await expect(upstreamGateMode(contextFor())).resolves.toBe("enforce");
    expect(upstreamGateModeOf).toHaveBeenCalledWith([]);
  });

  it("returns audit and reads no inventory when the main checkout cannot be found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    await expect(upstreamGateMode(contextFor())).resolves.toBe("audit");
    expect(readInventory).not.toHaveBeenCalled();
  });

  it("passes an inventory error through, so a broken inventory stops the judge", async () => {
    const error = new GuardrailError("bad row");
    vi.mocked(readInventory).mockRejectedValue(error);

    await expect(upstreamGateMode(contextFor())).rejects.toBe(error);
  });
});
