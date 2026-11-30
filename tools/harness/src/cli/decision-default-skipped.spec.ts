import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDecisions } from "../decision/index.js";
import { readDueDecisions } from "./decision-default-reads.js";
import {
  arrangeDefaults,
  AUDIT_OFF,
  command,
  context,
  DUE,
  printed,
} from "./decision-default-support.js";

// The skipped list is the unit's: the command prints each decision the reads skipped, with its reason, and the
// due ones under --json. The default run is mocked, so each test asserts what the command prints. Each module
// with behaviour the command imports is mocked here; the flag module stays real for its error class (#2836).

vi.mock("../decision/index.js", () => ({
  decisionDefaultOn: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
  defaultDecisions: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  FlagError: (await importOriginal<typeof import("../flag/index.js")>())
    .FlagError,
}));
vi.mock("./decision-default-help.js", () => ({ decisionDefaultHelp: {} }));
vi.mock("./decision-default-ports.js", () => ({
  dryRunnerOf: vi.fn(),
  ledgerPortOf: vi.fn(),
}));
vi.mock("./decision-default-reads.js", () => ({
  readDueDecisions: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  arrangeDefaults();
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
