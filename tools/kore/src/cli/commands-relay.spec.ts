import { beforeEach, describe, expect, it, vi } from "vitest";
import { startJudge } from "../relay/index.js";
import type { CommandContext } from "./context.js";
import { relayCommand } from "./commands-relay.js";
import { parseArgs } from "./flags.js";
import { print } from "./output.js";

vi.mock("../relay/judge-turn.js");
vi.mock("./output.js");

const RUNNER = { run: vi.fn() };

function contextOf(
  action: string | undefined,
  args: string[],
  json = false,
): CommandContext {
  return {
    command: "relay",
    action,
    parsed: parseArgs(args),
    repository: { root: "/repo" },
    environmentName: "local",
    runner: RUNNER,
    json,
    mutate: vi.fn(),
  } as unknown as CommandContext;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("kore relay judge starts the judge of the pull request it names", () => {
  it("starts the judge of the pull request named by --pr, and exits 0 when one starts", async () => {
    vi.mocked(startJudge).mockResolvedValue({
      started: true,
      name: "judge-42",
    });

    const code = await relayCommand(
      contextOf("judge", ["judge", "--pr", "42"], true),
    );

    expect(code).toBe(0);
    expect(startJudge).toHaveBeenCalledWith(
      { pr: "42", repoRoot: "/repo" },
      RUNNER,
    );
    expect(print).toHaveBeenCalledWith(
      expect.objectContaining({ started: true }),
      true,
    );
  });

  it("exits 1 and prints the reason when no judge starts", async () => {
    vi.mocked(startJudge).mockResolvedValue({
      started: false,
      reason: "Pull request 42 has no runtime proof of head abc.",
    });

    const code = await relayCommand(contextOf("judge", ["--pr", "42"]));

    expect(code).toBe(1);
    expect(print).toHaveBeenCalledWith(
      expect.objectContaining({ started: false }),
      false,
    );
  });

  it("exits 1 and names the send-back when a call comes after the judge already ran on the head", async () => {
    vi.mocked(startJudge).mockResolvedValue({
      started: false,
      reason:
        "Pull request 42 already has a send-back by the judge on head abc. No judge starts again on the same head. Push a new head to judge it again.",
    });

    const code = await relayCommand(contextOf("judge", ["--pr", "42"]));

    expect(code).toBe(1);
    expect(print).toHaveBeenCalledWith(
      expect.objectContaining({
        started: false,
        reason: expect.stringContaining("already has a send-back by the judge"),
      }),
      false,
    );
  });

  it("throws the error that the judge start returns, so the command names the cause", async () => {
    vi.mocked(startJudge).mockResolvedValue({
      error: 'No pull request named "x". Pass the number of the pull request.',
    });

    await expect(
      relayCommand(contextOf("judge", ["--pr", "x"])),
    ).rejects.toThrow("No pull request named");
  });

  it("refuses a judge with no --pr, and says what to pass, and starts nothing", async () => {
    await expect(relayCommand(contextOf("judge", []))).rejects.toThrow(
      "kore relay judge --pr <number>",
    );
    expect(startJudge).not.toHaveBeenCalled();
  });

  it("refuses an action that is not judge, and names the one it has", async () => {
    await expect(
      relayCommand(contextOf("start", ["start", "--pr", "42"])),
    ).rejects.toThrow("kore relay judge --pr <number>");
    expect(startJudge).not.toHaveBeenCalled();
  });
});
