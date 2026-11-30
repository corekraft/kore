import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDecisions } from "../decision/index.js";
import {
  arrangeDefaults,
  command,
  context,
  DRY_RUN,
  DRY_RUNNER,
  DUE,
  LEDGER,
  PORT,
  REPO,
  ROOT,
  RUNNER,
} from "./decision-default-support.js";
import { dryRunnerOf, ledgerPortOf } from "./decision-default-ports.js";

// The dry run is the unit's: the command hands the run the dry-run runner and ledger port, and prints that nothing
// was written. The run's own writes are its own spec's (decision/default.spec.ts). Each module with behaviour the
// command imports is mocked here; the flag module stays real for its error class.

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
