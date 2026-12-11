import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceOnActionsOn } from "./evidence-on-actions-flag.js";
import { evidenceOnActions } from "./pr-evidence-actions.js";
import { onActionsWhenOn } from "./pr-evidence-route.js";
import { writerAuthorOf } from "./pr-author-marker.js";

vi.mock("./evidence-on-actions-flag.js", () => ({
  evidenceOnActionsOn: vi.fn(),
}));
vi.mock("./pr-evidence-actions.js", () => ({ evidenceOnActions: vi.fn() }));
vi.mock("./pr-author-marker.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pr-author-marker.js")>()),
  writerAuthorOf: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({
  repoOf: vi.fn(() => Promise.resolve("corekraft/kore")),
}));

const readFile = vi.fn<(path: string) => Promise<string>>();
const context = { deps: { fs: { readFile } } } as unknown as CommandContext;
const refuse = vi.fn<() => Promise<unknown>>();
const inputs = { commands: ["npm test"], tests: ["npm run spec"] };
const BODY = "sender: writer w1 (pr open)\nSummary.\n";
const WRITER = { session: "w1", model: "claude-haiku-5-5" };

const run = vi.fn<(...args: unknown[]) => Promise<unknown>>();
const writerContext = {
  deps: {
    fs: { readFile },
    runner: { run },
    root: () => Promise.resolve("/repo"),
  },
} as unknown as CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(evidenceOnActionsOn).mockResolvedValue(true);
  vi.mocked(evidenceOnActions).mockResolvedValue(0);
  vi.mocked(writerAuthorOf).mockResolvedValue(undefined);
  run.mockResolvedValue({
    code: 0,
    stdout: JSON.stringify({ body: BODY }),
    stderr: "",
  });
  refuse.mockResolvedValue(undefined);
});

describe("onActionsWhenOn writes a writer's author line into the body before it starts the workflow", () => {
  it("adds the writer's author line to the PR body, then starts the workflow", async () => {
    vi.mocked(writerAuthorOf).mockResolvedValue(WRITER);

    await onActionsWhenOn(writerContext, 2192, inputs, refuse);

    const edit = run.mock.calls.findIndex(
      ([, args]) => (args as string[])[1] === "edit",
    );
    expect(run.mock.calls[edit]).toEqual([
      "gh",
      ["pr", "edit", "2192", "--repo", "corekraft/kore", "--body-file", "-"],
      {
        cwd: "/repo",
        input:
          "sender: writer w1 (pr open)\n<!-- loop-change-author session=w1 model=claude-haiku-5-5 -->\nSummary.\n",
      },
    ]);
    expect(run.mock.invocationCallOrder[edit]).toBeLessThan(
      vi.mocked(evidenceOnActions).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("adds no line and starts no workflow when the check refuses", async () => {
    vi.mocked(writerAuthorOf).mockResolvedValue(WRITER);
    refuse.mockRejectedValue(new JudgeError("command 1 reaches a cluster"));

    await expect(
      onActionsWhenOn(writerContext, 2192, inputs, refuse),
    ).rejects.toThrow("command 1 reaches a cluster");

    expect(run).not.toHaveBeenCalled();
    expect(evidenceOnActions).not.toHaveBeenCalled();
  });

  it("adds no line for a session that is not a writer, and starts the workflow as before", async () => {
    await onActionsWhenOn(writerContext, 2192, inputs, refuse);

    expect(run).not.toHaveBeenCalled();
    expect(evidenceOnActions).toHaveBeenCalledTimes(1);
  });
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
