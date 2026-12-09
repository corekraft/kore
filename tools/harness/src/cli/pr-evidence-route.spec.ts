import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceOnActionsOn } from "./evidence-on-actions-flag.js";
import { evidenceOnActions } from "./pr-evidence-actions.js";
import { onActionsWhenOn } from "./pr-evidence-route.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
}));
vi.mock("./evidence-on-actions-flag.js", () => ({
  evidenceOnActionsOn: vi.fn(),
}));
vi.mock("./pr-evidence-actions.js", () => ({ evidenceOnActions: vi.fn() }));

const readFile = vi.fn<(path: string) => Promise<string>>();
const context = { deps: { fs: { readFile } } } as unknown as CommandContext;
const refuse = vi.fn<() => Promise<unknown>>();
const inputs = { commands: ["npm test"], tests: ["npm run spec"] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(evidenceOnActionsOn).mockResolvedValue(true);
  vi.mocked(evidenceOnActions).mockResolvedValue(0);
  refuse.mockResolvedValue(undefined);
});

describe("onActionsWhenOn leaves the run on this host while the flag is off", () => {
  it("takes no run and checks nothing, so pr evidence runs here as before", async () => {
    vi.mocked(evidenceOnActionsOn).mockResolvedValue(false);

    expect(
      await onActionsWhenOn(context, 2192, inputs, refuse),
    ).toBeUndefined();

    expect(refuse).not.toHaveBeenCalled();
    expect(evidenceOnActions).not.toHaveBeenCalled();
  });
});

describe("onActionsWhenOn starts the workflow while the flag is on", () => {
  it("checks the commands first, then starts the workflow and returns its exit code", async () => {
    vi.mocked(evidenceOnActions).mockResolvedValue(1);

    expect(await onActionsWhenOn(context, 2192, inputs, refuse)).toBe(1);

    expect(evidenceOnActions).toHaveBeenCalledWith(context, 2192, inputs);
    expect(refuse.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(evidenceOnActions).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("starts no workflow when the check refuses", async () => {
    refuse.mockRejectedValue(new JudgeError("command 1 reaches a cluster"));

    await expect(
      onActionsWhenOn(context, 2192, inputs, refuse),
    ).rejects.toThrow("command 1 reaches a cluster");
    expect(evidenceOnActions).not.toHaveBeenCalled();
  });

  it("reads the --diagram file here and sends its text, since the runner cannot read this host's files", async () => {
    readFile.mockResolvedValue("graph TD; A-->B");

    await onActionsWhenOn(
      context,
      2192,
      { ...inputs, diagram: ".kore/d.mmd" },
      refuse,
    );

    expect(readFile).toHaveBeenCalledWith(".kore/d.mmd");
    expect(evidenceOnActions).toHaveBeenCalledWith(context, 2192, {
      ...inputs,
      diagram: { text: "graph TD; A-->B" },
    });
  });

  it("passes diagram text that is already text without reading a file", async () => {
    await onActionsWhenOn(
      context,
      2192,
      { ...inputs, diagram: { text: "graph TD; A-->B" } },
      refuse,
    );

    expect(readFile).not.toHaveBeenCalled();
    expect(evidenceOnActions).toHaveBeenCalledWith(
      context,
      2192,
      expect.objectContaining({ diagram: { text: "graph TD; A-->B" } }),
    );
  });

  it("refuses an empty --diagram file, naming it, and starts no workflow", async () => {
    readFile.mockResolvedValue("  \n");

    await expect(
      onActionsWhenOn(context, 2192, { ...inputs, diagram: "d.mmd" }, refuse),
    ).rejects.toThrow(
      "The --diagram file d.mmd is empty, so it holds no diagram. Write the Mermaid diagram into it, then rerun harness pr evidence.",
    );
    expect(evidenceOnActions).not.toHaveBeenCalled();
  });

  it("refuses an unreadable --diagram file with the reason, and starts no workflow", async () => {
    readFile.mockRejectedValue(new Error("ENOENT"));

    await expect(
      onActionsWhenOn(context, 2192, { ...inputs, diagram: "d.mmd" }, refuse),
    ).rejects.toThrow(
      "harness pr evidence could not read the --diagram file d.mmd: ENOENT. Write the Mermaid diagram into that file, then rerun.",
    );
    expect(evidenceOnActions).not.toHaveBeenCalled();
  });
});
