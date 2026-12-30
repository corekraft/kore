import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Command, CommandContext, CliDeps } from "../runtime/index.js";
import { sessionCommands } from "../session/index.js";
import { ticketTakeGate } from "./pr-from-result-ticket-gate.js";
import {
  gatedSessionCommands,
  gatedSpawnCommand,
} from "./session-spawn-gate.js";

vi.mock("./pr-from-result-ticket-gate.js", () => ({
  ticketTakeGate: vi.fn(),
}));

const REFUSAL =
  "Ticket #9793 cannot be taken by `harness pr from-result`: the ticket has no `Safety pattern:` line. Add the line to the ticket on GitHub, then rerun.";

function commandOf(run: ReturnType<typeof vi.fn>): Command {
  return {
    summary: "start a session",
    help: {
      purpose: "Start it.",
      when: "When a session starts.",
      whenNot: "When it does not.",
      flags: {},
      examples: [],
      exits: [],
      effects: { kind: "mutates", detail: "starts a session" },
      seeAlso: [],
    },
    run,
  } as unknown as Command;
}

function contextOf(
  options: Record<string, string | boolean>,
  json = false,
): {
  context: CommandContext;
  run: ReturnType<typeof vi.fn>;
  stderr: ReturnType<typeof vi.fn<(text: string) => void>>;
} {
  const run = vi.fn(async () => 0);
  const stderr = vi.fn<(text: string) => void>();
  const deps = {
    stderr,
    stdout: vi.fn(),
    runner: { run: vi.fn() },
    fs: {},
    root: vi.fn(async () => "/repo"),
  } as unknown as CliDeps;
  return {
    context: { json, options, deps },
    run,
    stderr,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ticketTakeGate).mockResolvedValue(undefined);
});

describe("spawn with the ticket gate off or not for a ticket", () => {
  it("runs the old spawn path when the ticket gate refuses no ticket", async () => {
    const { context, run } = contextOf({
      role: "writer",
      idea: "#9793",
      name: "writer-ticket-9793",
    });
    const gated = gatedSpawnCommand(commandOf(run));

    await expect(gated.run(context)).resolves.toBe(0);

    expect(ticketTakeGate).toHaveBeenCalledExactlyOnceWith(
      context.deps,
      "writer",
      "#9793",
    );
    expect(run).toHaveBeenCalledExactlyOnceWith(context);
  });

  it("runs the old spawn path without a gate read for a role that is not a writer", async () => {
    const { context, run } = contextOf({ role: "judge", idea: "#9793" });
    const gated = gatedSpawnCommand(commandOf(run));

    await expect(gated.run(context)).resolves.toBe(0);

    expect(ticketTakeGate).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledOnce();
  });

  it("runs the old spawn path without a gate read when the idea is not a ticket number", async () => {
    const { context, run } = contextOf({ role: "writer", idea: "abc" });
    const gated = gatedSpawnCommand(commandOf(run));

    await expect(gated.run(context)).resolves.toBe(0);

    expect(ticketTakeGate).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledOnce();
  });
});

describe("spawn with a refusal from the ticket gate", () => {
  it("refuses before the session command runs, and prints the refusal", async () => {
    vi.mocked(ticketTakeGate).mockResolvedValue(REFUSAL);
    const { context, run, stderr } = contextOf({
      role: "writer",
      idea: "#9793",
      name: "writer-ticket-9793",
    });
    const gated = gatedSpawnCommand(commandOf(run));

    await expect(gated.run(context)).resolves.toBe(1);

    expect(run).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledExactlyOnceWith(`${REFUSAL}\n`);
  });

  it("prints the refusal as JSON first when the command was given --json", async () => {
    vi.mocked(ticketTakeGate).mockResolvedValue(REFUSAL);
    const { context, run, stderr } = contextOf(
      { role: "writer", idea: "9793" },
      true,
    );
    const gated = gatedSpawnCommand(commandOf(run));

    await expect(gated.run(context)).resolves.toBe(1);

    expect(run).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      `${JSON.stringify({ error: REFUSAL })}\n${REFUSAL}\n`,
    );
  });
});

describe("the session command table wraps only spawn", () => {
  it("gates spawn and keeps every other session command as it was", async () => {
    const shareOf = vi.fn();
    const table = gatedSessionCommands(shareOf);
    const plain = sessionCommands(shareOf);
    const { context } = contextOf({ role: "writer", idea: "#9793" });

    await table["spawn"]?.run(context);

    expect(table["spawn"]).not.toBe(plain["spawn"]);
    expect(table["wait"]).toBe(plain["wait"]);
    expect(ticketTakeGate).toHaveBeenCalledOnce();
  });
});
