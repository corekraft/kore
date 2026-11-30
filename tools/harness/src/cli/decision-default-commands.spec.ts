import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionDefaultOn,
  decisionTwoWayCheckOn,
  defaultDecisions,
  type DueDecision,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { contextWith } from "./command-support.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { dryRunnerOf, ledgerPortOf } from "./decision-default-ports.js";
import { readDueDecisions, repoOf } from "./decision-default-reads.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

// The command is the unit: the flags, the ledger, the reads, the ports and the default run are mocked, so each
// test asserts what the command reads and hands the run, and what it prints or refuses. The run's own writes
// are its own spec's (decision/default.spec.ts). Only FlagError, an error class, is real.

vi.mock("../decision/index.js");
vi.mock("./decision-default-ports.js");
vi.mock("./decision-default-reads.js");
vi.mock("./ledger-commands.js");
vi.mock("./poll-helpers.js");

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";
const ROOT = "/repo";
const NOW = new Date("2026-11-30T12:00:00.000Z");
const ENV = { KORE_ROLE: "lead" };
const FS = { read: "fs" };
const RUNNER = { run: vi.fn() };
const DRY_RUNNER = { run: "dry" };
const LEDGER = { list: "ledger" };
const PORT = { ledger: "port" };
const DUE = [{ rule: { issue: 7 } }] as never as DueDecision[];

const AUDIT_OFF =
  "decision-default-on-silence is off, so this run only audits: it posts and records what it would default, and closes and relabels nothing.\n";
const AUDIT_CHECK_OFF =
  "decision-default-on-silence is on, but decision-two-way-check is off, so this run only audits (fail closed): it posts and records what it would default, and closes and relabels nothing.\n";
const DRY_RUN = "Dry run: nothing written.\n";

const context = (
  options: Record<string, string | boolean> = {},
  json = false,
) => {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    clock: { now: () => NOW },
    runner: RUNNER,
    fs: FS,
    env: ENV,
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
  };
  return { ctx: contextWith(deps, options, json), deps };
};

const command = () => decisionDefaultCommands["default"];

/** Everything the command printed to stdout, in order, as one text. */
const printed = (deps: { stdout: { mock: { calls: [string][] } } }) =>
  deps.stdout.mock.calls.map(([text]) => text).join("");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(repoOf).mockResolvedValue({ value: REPO });
  vi.mocked(decisionDefaultOn).mockResolvedValue(false);
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(readDueDecisions).mockResolvedValue({
    value: { due: DUE, skipped: [] },
  });
  vi.mocked(ledgerPortOf).mockReturnValue(PORT as never);
  vi.mocked(dryRunnerOf).mockReturnValue(DRY_RUNNER as never);
  vi.mocked(defaultDecisions).mockResolvedValue([]);
});

describe("decision default acts only when decision-default-on-silence and decision-two-way-check are both on", () => {
  it("audits, and says why, when decision-default-on-silence is off", async () => {
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(AUDIT_OFF);
    expect(defaultDecisions).toHaveBeenCalledWith(
      { runner: RUNNER, target: { repo: REPO, cwd: ROOT }, ledger: PORT },
      {
        defaultOn: false,
        off: "decision-default-on-silence",
        twoWayOn: true,
        env: ENV,
      },
      DUE,
    );
  });

  it("audits with the default acting off, and says why, when decision-default-on-silence is on but decision-two-way-check is off", async () => {
    vi.mocked(decisionDefaultOn).mockResolvedValue(true);
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx, deps } = context();

    await command()?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(AUDIT_CHECK_OFF);
    expect(defaultDecisions).toHaveBeenCalledWith(
      expect.anything(),
      {
        defaultOn: false,
        off: "decision-two-way-check",
        twoWayOn: false,
        env: ENV,
      },
      DUE,
    );
  });

  it("acts, and prints no mode line, when both flags are on", async () => {
    vi.mocked(decisionDefaultOn).mockResolvedValue(true);
    vi.mocked(defaultDecisions).mockResolvedValue([
      { issue: 7, action: "defaulted", reasons: ["the recommendation stands"] },
    ]);
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(0);

    expect(defaultDecisions).toHaveBeenCalledWith(
      expect.anything(),
      { defaultOn: true, twoWayOn: true, env: ENV },
      DUE,
    );
    expect(deps.stdout).toHaveBeenCalledExactlyOnceWith(
      "#7 defaulted: the recommendation stands\n",
    );
  });
});

describe("a malformed overlay refuses with exit 1 and runs nothing", () => {
  it("refuses with the flag's message when decision-default-on-silence cannot be read", async () => {
    vi.mocked(decisionDefaultOn).mockRejectedValue(
      new FlagError("local overlay is malformed"),
    );
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("local overlay is malformed\n");
    expect(readDueDecisions).not.toHaveBeenCalled();
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("refuses with the flag's message when decision-two-way-check cannot be read", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError("local overlay is malformed"),
    );
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("local overlay is malformed\n");
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not a flag error", async () => {
    vi.mocked(decisionDefaultOn).mockRejectedValue(new Error("disk gone"));
    const { ctx } = context();

    await expect(command()?.run(ctx)).rejects.toThrow("disk gone");
  });
});

describe("decision default's dry run hands the run the dry-run ports and prints that nothing was written", () => {
  it("hands the run the dry-run runner and the ledger port for a dry run", async () => {
    const { ctx } = context({ "dry-run": true });

    await command()?.run(ctx);

    expect(dryRunnerOf).toHaveBeenCalledWith(RUNNER);
    expect(ledgerPortOf).toHaveBeenCalledWith(LEDGER, true);
    expect(defaultDecisions).toHaveBeenCalledWith(
      { runner: DRY_RUNNER, target: { repo: REPO, cwd: ROOT }, ledger: PORT },
      expect.anything(),
      DUE,
    );
  });

  it("hands a real run the real runner and a live ledger port, never a dry-run one", async () => {
    const { ctx } = context();

    await command()?.run(ctx);

    expect(dryRunnerOf).not.toHaveBeenCalled();
    expect(ledgerPortOf).toHaveBeenCalledWith(LEDGER, false);
    expect(defaultDecisions).toHaveBeenCalledWith(
      expect.objectContaining({ runner: RUNNER }),
      expect.anything(),
      DUE,
    );
  });

  it("ends a dry run's text by saying nothing was written", async () => {
    vi.mocked(defaultDecisions).mockResolvedValue([
      { issue: 7, action: "would-default", reasons: ["r"] },
    ]);
    const { ctx, deps } = context({ "dry-run": true });

    await command()?.run(ctx);

    expect(deps.stdout).toHaveBeenLastCalledWith(DRY_RUN);
  });
});

describe("decision default lists the decisions it skipped", () => {
  it("prints each skipped decision with its reason", async () => {
    vi.mocked(readDueDecisions).mockResolvedValue({
      value: {
        due: [],
        skipped: [
          {
            issue: 9,
            reason: "its brief is not readable: question (no question)",
          },
        ],
      },
    });
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(0);

    expect(printed(deps)).toBe(
      `${AUDIT_OFF}Skipped #9: its brief is not readable: question (no question)\n`,
    );
  });

  it("names the skipped decisions and the due ones under --json, with the mode and its reason", async () => {
    vi.mocked(readDueDecisions).mockResolvedValue({
      value: {
        due: DUE,
        skipped: [
          { issue: 9, reason: "its brief is not readable: question (x)" },
        ],
      },
    });
    vi.mocked(defaultDecisions).mockResolvedValue([
      { issue: 7, action: "would-default", reasons: ["r"] },
    ]);
    const { ctx, deps } = context({}, true);

    await command()?.run(ctx);

    const output = deps.stdout.mock.calls[0]?.[0] ?? "";
    expect(JSON.parse(output)).toEqual({
      dryRun: false,
      mode: "audit",
      reason: AUDIT_OFF.trimEnd(),
      decisions: [{ issue: 7, action: "would-default", reasons: ["r"] }],
      skipped: [
        { issue: 9, reason: "its brief is not readable: question (x)" },
      ],
    });
  });

  it("says no open decision has a readable brief when there is nothing to default or list", async () => {
    vi.mocked(readDueDecisions).mockResolvedValue({
      value: { due: [], skipped: [] },
    });
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(0);

    expect(printed(deps)).toBe(
      `${AUDIT_OFF}No open shape:decision issue has a readable brief to default.\n`,
    );
  });
});

describe("decision default refuses with exit 1 when a read or a step fails", () => {
  it("refuses with the repository read's message and runs nothing", async () => {
    vi.mocked(repoOf).mockResolvedValue({ error: "gh repo view failed" });
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("gh repo view failed\n");
    expect(readDueDecisions).not.toHaveBeenCalled();
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("refuses with the owner's login read's message and runs nothing", async () => {
    vi.mocked(ownerLogin).mockResolvedValue({ error: "gh api user failed" });
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("gh api user failed\n");
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("refuses with the reads' message when the decisions cannot be read", async () => {
    vi.mocked(readDueDecisions).mockResolvedValue({
      error: "gh issue view failed for #7",
    });
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("gh issue view failed for #7\n");
    expect(defaultDecisions).not.toHaveBeenCalled();
  });

  it("exits 1 and names the error of a decision whose step failed, leaving the rest in its results", async () => {
    vi.mocked(defaultDecisions).mockResolvedValue([
      {
        issue: 7,
        action: "defaulted",
        reasons: [],
        error: "gh issue close failed for #7: boom",
      },
    ]);
    vi.mocked(decisionDefaultOn).mockResolvedValue(true);
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "gh issue close failed for #7: boom\n",
    );
  });
});
