import { beforeEach, describe, expect, it, vi } from "vitest";
import { decisionCharterMatcherOn } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { formatSender, senderFrom } from "../sender/index.js";
import {
  TriageError,
  githubTriagePorts,
  loopTriageOn,
  repositoryOf,
  runTriage,
  sessionPorts,
} from "../triage/index.js";
import { triageCommands } from "./triage-commands.js";

vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("../sender/index.js", () => ({
  formatSender: vi.fn(),
  senderFrom: vi.fn(),
}));
vi.mock("../triage/index.js", () => ({
  TriageError: class extends Error {},
  githubTriagePorts: vi.fn(),
  loopTriageOn: vi.fn(),
  repositoryOf: vi.fn(),
  runTriage: vi.fn(),
  sessionPorts: vi.fn(),
}));
vi.mock("./triage-help.js", () => ({ triageRunHelp: {} }));
vi.mock("../decision/index.js", () => ({
  markerAuthorsOn: vi.fn(() => Promise.resolve(false)),
  decisionCharterMatcherOn: vi.fn(),
  ownerPageGateOn: vi.fn(() => Promise.resolve(false)),
}));

let out: string;
let err: string;

function context(json = false): CommandContext {
  return {
    json,
    options: {},
    deps: {
      fs: {},
      runner: {},
      env: {},
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => {
        out += text;
      },
      stderr: (text: string) => {
        err += text;
      },
    },
  } as unknown as CommandContext;
}

const run = (json?: boolean) => triageCommands["run"]!.run(context(json));

beforeEach(() => {
  out = "";
  err = "";
  vi.clearAllMocks();
  vi.mocked(loopTriageOn).mockResolvedValue(true);
  vi.mocked(decisionCharterMatcherOn).mockResolvedValue(false);
  vi.mocked(senderFrom).mockReturnValue({ command: "triage run" });
  vi.mocked(formatSender).mockReturnValue("sender: x");
  vi.mocked(repositoryOf).mockResolvedValue("o/r");
  vi.mocked(githubTriagePorts).mockReturnValue({
    repositoryLabels: "labels",
  } as never);
  vi.mocked(sessionPorts).mockReturnValue({ proposal: "ask" } as never);
  vi.mocked(runTriage).mockResolvedValue([
    { number: 5, outcome: "left", message: "why" },
  ]);
});

describe("harness triage run", () => {
  it("summarises the reader session it starts and the pending outcome", () => {
    const { summary } = triageCommands["run"]!;

    expect(summary).toContain("reader session");
    expect(summary).toContain("pending");
  });

  it("reads and writes nothing while loop-triage is off", async () => {
    vi.mocked(loopTriageOn).mockResolvedValue(false);

    expect(await run()).toBe(0);
    expect(out).toContain("loop-triage is off");
    expect(repositoryOf).not.toHaveBeenCalled();
    expect(githubTriagePorts).not.toHaveBeenCalled();
    expect(runTriage).not.toHaveBeenCalled();
  });

  it("keeps the flag-off answer machine-readable on request", async () => {
    vi.mocked(loopTriageOn).mockResolvedValue(false);

    await run(true);

    expect(JSON.parse(out)).toEqual({ flag: "off", issues: [] });
  });

  it("runs with the sender line and prints each issue's outcome", async () => {
    expect(await run()).toBe(0);

    expect(senderFrom).toHaveBeenCalledWith({}, "triage run");
    expect(githubTriagePorts).toHaveBeenCalledWith({}, "/repo", "o/r");
    expect(sessionPorts).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      expect.any(Function),
    );
    expect(out).toBe("#5 left: why\n");
  });

  it("says so when nothing needs triage", async () => {
    vi.mocked(runTriage).mockResolvedValue([]);

    await run();

    expect(out).toContain("No open issue is labelled needs-triage");
  });

  it("prints the outcomes as JSON on request", async () => {
    await run(true);

    expect(JSON.parse(out)).toEqual({
      issues: [{ number: 5, outcome: "left", message: "why" }],
    });
  });

  it("exits 1 when an issue failed", async () => {
    vi.mocked(runTriage).mockResolvedValue([
      { number: 5, outcome: "failed", message: "no" },
    ]);

    expect(await run()).toBe(1);
  });

  it("writes nothing when the sender cannot be named", async () => {
    vi.mocked(senderFrom).mockReturnValue({ error: "no name" });

    expect(await run()).toBe(1);
    expect(err).toBe("no name\n");
    expect(runTriage).not.toHaveBeenCalled();
  });

  it.each([new TriageError("gh down"), new FlagError("bad overlay")])(
    "exits 1 and names the cause of %s",
    async (error) => {
      vi.mocked(loopTriageOn).mockRejectedValue(error);

      expect(await run()).toBe(1);
      expect(err).toBe(`${error.message}\n`);
    },
  );

  it("rethrows an error it does not expect", async () => {
    vi.mocked(runTriage).mockRejectedValue(new Error("bug"));

    await expect(run()).rejects.toThrow("bug");
  });
});

describe("harness triage run under decision-charter-matcher", () => {
  it("routes by the charter matcher when the local overlay turns it on", async () => {
    vi.mocked(decisionCharterMatcherOn).mockResolvedValue(true);

    expect(await run()).toBe(0);

    expect(decisionCharterMatcherOn).toHaveBeenCalledWith({}, "/repo");
    expect(runTriage).toHaveBeenCalledWith(
      expect.anything(),
      "sender: x",
      expect.objectContaining({ charterOn: true }),
    );
  });

  it("routes by the reserved list when the overlay leaves it off", async () => {
    expect(await run()).toBe(0);

    expect(runTriage).toHaveBeenCalledWith(
      { repositoryLabels: "labels", proposal: "ask" },
      "sender: x",
      expect.objectContaining({ charterOn: false }),
    );
  });
});
