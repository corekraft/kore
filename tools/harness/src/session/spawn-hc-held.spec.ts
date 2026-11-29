import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals, terminalError } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import { hcMessage } from "./backend.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { briefOperand } from "./spawn-hc-brief.js";
import { startSession } from "./spawn-hc-start.js";
import { recordLaunch } from "./spawn-record.js";

vi.mock("./backend.js", () => ({
  hcMessage: vi.fn(
    (error: { error: { message: string } }) => `hc: ${error.error.message}`,
  ),
}));
vi.mock("./spawn-hc-brief.js");
vi.mock("./spawn-record.js");

const BUNDLE = "/main/skills/bin/harness.mjs";
const OPERAND = "Decide the question.";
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
  "--hold",
];

let deps: FakeDeps;
let terminals: FakeTerminals;
let registry: ReturnType<typeof fakeRegistry>;
let admitted: Admitted;

/** The pane's screen as it shows after one poll: the banner names the model. */
function showOnNextPoll(text: string): void {
  deps.clock.sleep.mockImplementationOnce(() => {
    terminals.emit("t2", text);
    return Promise.resolve();
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["bash"], cwd: "/w" });
  registry = fakeRegistry();
  registry.create.mockResolvedValue(undefined);
  registry.write.mockResolvedValue(undefined);
  vi.mocked(briefOperand).mockResolvedValue(OPERAND);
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
    showOnNextPoll("Sonnet 5.5 · Max");

    await startSession(deps, admitted);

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

describe("startSession sends the brief once the pane's model verifies", () => {
  it("sends the brief to the pane, records the launch, and returns the verified model", async () => {
    showOnNextPoll("Sonnet 5.5 · Max");

    await expect(startSession(deps, admitted)).resolves.toStrictEqual({
      terminal: "t2",
      verified: "claude-sonnet-5-5",
    });

    expect(deps.fs.writeFile).toHaveBeenCalledExactlyOnceWith(
      `/main/.kore/brief/${NAME}.md`,
      expect.stringContaining(OPERAND),
    );
    expect(terminals.sent("t2")).toStrictEqual([
      `Your brief is in /main/.kore/brief/${NAME}.md. Read that file in full and do the work it describes.`,
    ]);
    expect(recordLaunch).toHaveBeenCalledOnce();
  });
});

describe("startSession stops a held pane whose model drifted, with no brief sent", () => {
  it("fails naming both models and the --model relaunch, closes the record as blocked, and stops the pane", async () => {
    showOnNextPoll("Haiku 5.5 · Max");

    const result = await startSession(deps, admitted);

    expect(result).toStrictEqual({
      error: `${NAME} runs Haiku 5.5, but Sonnet 5.5 (claude-sonnet-5-5) was requested. Its brief was not sent. Relaunch it with --model claude-sonnet-5-5: rerun session spawn --role challenger --name ${NAME} --model claude-sonnet-5-5 with the same brief. Its pane was stopped and its record closed as blocked.`,
    });
    expect(terminals.sent("t2")).toStrictEqual([]);
    expect(deps.fs.writeFile).not.toHaveBeenCalled();
    expect(recordLaunch).not.toHaveBeenCalled();
    expect(await terminals.get("t2")).toMatchObject({ state: "finished" });
    expect(registry.write).toHaveBeenLastCalledWith(
      expect.objectContaining({
        closedAt: expect.any(String),
        result: {
          outcome: "blocked",
          at: expect.any(String),
          summary: expect.stringContaining("runs Haiku 5.5"),
        },
      }),
    );
  });
});

describe("startSession stops a held pane whose model cannot be observed, with no brief sent", () => {
  it("fails naming why the model is unobservable and the relaunch, and sends no brief", async () => {
    const result = await startSession(deps, admitted);

    expect(result).toStrictEqual({
      error: `${NAME}'s model could not be verified: its screen showed no model name within 60 s. Its brief was not sent. Relaunch it with --model claude-sonnet-5-5: rerun session spawn --role challenger --name ${NAME} --model claude-sonnet-5-5 with the same brief. Its pane was stopped and its record closed as blocked.`,
    });
    expect(terminals.sent("t2")).toStrictEqual([]);
    expect(await terminals.get("t2")).toMatchObject({ state: "finished" });
  });
});

describe("startSession refuses a model with no display name before any pane starts", () => {
  it("names the model, starts nothing and writes no record", async () => {
    admitted.requested.values.model = "claude-future-9";
    const run = vi.spyOn(terminals, "run");

    await expect(startSession(deps, admitted)).resolves.toStrictEqual({
      error: `claude-future-9 has no display name the harness knows, so ${NAME}'s model cannot be verified. Nothing was started. Pass a model the harness names, such as claude-haiku-5-5 or claude-sonnet-5-5.`,
    });
    expect(run).not.toHaveBeenCalled();
    expect(registry.create).not.toHaveBeenCalled();
  });
});

describe("startSession reports a held pane it cannot stop, and keeps its record open", () => {
  it("names the close the owner must run, and writes no blocked record", async () => {
    showOnNextPoll("Haiku 5.5 · Max");
    vi.spyOn(terminals, "kill").mockResolvedValueOnce(
      terminalError("unavailable", "hc is down"),
    );

    const result = await startSession(deps, admitted);

    expect(result).toMatchObject({
      error: expect.stringContaining(
        `hc could not stop the pane (hc: hc is down); close it with session close ${NAME}.`,
      ),
    });
    expect(registry.write).not.toHaveBeenCalledWith(
      expect.objectContaining({ closedAt: expect.any(String) }),
    );
  });
});

describe("startSession stops a held pane when hc refuses the brief", () => {
  it("names hc's refusal, and stops the pane with its record closed as blocked", async () => {
    showOnNextPoll("Sonnet 5.5 · Max");
    vi.spyOn(terminals, "send").mockResolvedValueOnce(
      terminalError("unavailable", "hc is down"),
    );

    const result = await startSession(deps, admitted);

    expect(hcMessage).toHaveBeenCalledWith(
      terminalError("unavailable", "hc is down"),
    );
    expect(result).toStrictEqual({
      error: `hc did not take ${NAME}'s brief: hc: hc is down. Its pane was stopped and its record closed as blocked.`,
    });
    expect(recordLaunch).not.toHaveBeenCalled();
  });
});
