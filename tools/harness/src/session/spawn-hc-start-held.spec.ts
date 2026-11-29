import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import { buildBrief } from "./brief.js";
import type { Admitted } from "./spawn-hc-admit.js";
import {
  isHeld,
  launchArgs,
  unknownHeldModel,
  verifyThenSend,
} from "./spawn-hc-held.js";
import { startSession } from "./spawn-hc-start.js";
import { recordLaunch } from "./spawn-record.js";

vi.mock("./backend.js");
vi.mock("./brief.js");
vi.mock("./spawn-hc-held.js");
vi.mock("./spawn-hc-brief.js");
vi.mock("./spawn-record.js");

const BUNDLE = "/main/skills/bin/harness.mjs";
const OPERAND = "Decide the question.";
const BRIEF = "The built brief for image-trust-challenger.";
const NAME = "image-trust-challenger";
const HELD_ARGV = [
  "node",
  BUNDLE,
  "session",
  "exec",
  "--role",
  "challenger",
  "--model",
  "claude-sonnet-5-5",
  "--effort",
  "high",
  "--name",
  NAME,
  "--hold",
];

let deps: FakeDeps;
let terminals: FakeTerminals;
let registry: ReturnType<typeof fakeRegistry>;
let admitted: Admitted;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
  registry = fakeRegistry();
  registry.create.mockResolvedValue(undefined);
  registry.write.mockResolvedValue(undefined);
  vi.mocked(buildBrief).mockReturnValue(BRIEF);
  vi.mocked(isHeld).mockReturnValue(true);
  vi.mocked(launchArgs).mockResolvedValue(["--hold"]);
  vi.mocked(unknownHeldModel).mockReturnValue(undefined);
  vi.mocked(verifyThenSend).mockResolvedValue({ verified: true });
  admitted = {
    requested: {
      values: {
        role: "challenger",
        name: NAME,
        brief: OPERAND,
        model: "claude-sonnet-5-5",
        effort: "high",
      },
      timeoutMs: 60_000,
      tier: { tierSource: "definition" },
    },
    parent: { parent: "t1", delivery: false },
    terminals,
    reserved: { registry: asRegistry(registry), cwd: "/repo", main: "/main" },
  };
});

describe("startSession starts a checked role held, with no brief in its argv", () => {
  it("runs the exec wrapper with --hold and no brief operand, under the parent", async () => {
    const run = vi.spyOn(terminals, "run");

    await startSession(deps, admitted);

    expect(buildBrief).toHaveBeenCalledExactlyOnceWith({
      task: OPERAND,
      name: NAME,
      role: "challenger",
    });
    expect(launchArgs).toHaveBeenCalledExactlyOnceWith(
      deps.fs,
      "/main",
      expect.objectContaining({ name: NAME, role: "challenger" }),
      BRIEF,
    );
    expect(run).toHaveBeenCalledExactlyOnceWith({
      argv: HELD_ARGV,
      name: NAME,
      cwd: "/repo",
      labels: {
        "kore-session": NAME,
        role: "challenger",
        model: "claude-sonnet-5-5",
      },
      parent: "t1",
    });
  });
});

describe("startSession hands a held pane to verifyThenSend, then records the launch once it verifies", () => {
  it("passes the held pane and its brief to verifyThenSend, and returns the verified model", async () => {
    await expect(startSession(deps, admitted)).resolves.toStrictEqual({
      terminal: "t2",
      verified: "claude-sonnet-5-5",
    });

    expect(verifyThenSend).toHaveBeenCalledExactlyOnceWith(
      deps,
      admitted,
      expect.objectContaining({ name: NAME, paneId: "t2", terminal: "t2" }),
      "t2",
      BRIEF,
    );
    expect(recordLaunch).toHaveBeenCalledOnce();
  });

  it("returns verifyThenSend's refusal, and records no launch", async () => {
    vi.mocked(verifyThenSend).mockResolvedValue({ error: "REFUSAL." });

    await expect(startSession(deps, admitted)).resolves.toStrictEqual({
      error: "REFUSAL.",
    });

    expect(verifyThenSend).toHaveBeenCalledOnce();
    expect(recordLaunch).not.toHaveBeenCalled();
  });
});

describe("startSession refuses a held model with no display name before any pane starts", () => {
  it("returns the refusal, starts nothing, and writes no record", async () => {
    vi.mocked(unknownHeldModel).mockReturnValue("UNKNOWN.");
    const run = vi.spyOn(terminals, "run");

    await expect(startSession(deps, admitted)).resolves.toStrictEqual({
      error: "UNKNOWN.",
    });

    expect(unknownHeldModel).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        name: NAME,
        role: "challenger",
        model: "claude-sonnet-5-5",
      }),
    );
    expect(run).not.toHaveBeenCalled();
    expect(registry.create).not.toHaveBeenCalled();
    expect(verifyThenSend).not.toHaveBeenCalled();
  });
});

describe("startSession starts a role that is not held unchecked", () => {
  it("gives the brief operand as before, and records the launch without verifying", async () => {
    vi.mocked(isHeld).mockReturnValue(false);
    vi.mocked(launchArgs).mockResolvedValue([OPERAND]);
    const run = vi.spyOn(terminals, "run");

    await expect(startSession(deps, admitted)).resolves.toStrictEqual({
      terminal: "t2",
    });

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: expect.arrayContaining([OPERAND]),
      }),
    );
    expect(verifyThenSend).not.toHaveBeenCalled();
    expect(recordLaunch).toHaveBeenCalledOnce();
  });
});
