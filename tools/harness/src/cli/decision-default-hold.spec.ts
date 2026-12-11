import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDecisions } from "../decision/index.js";
import {
  arrangeDefaults,
  command,
  context,
  OWNER,
  printed,
  REPO,
} from "./decision-default-support.js";
import { readDueDecisions, readOwnerStop } from "./decision-default-reads.js";

vi.mock("../decision/index.js", () => ({
  ownerPageGateOn: vi.fn(async () => false),
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionKeepMoneyOnlyOn: vi.fn(),
  decisionDefaultMoneyScreenOn: vi.fn(),
  decisionMoneyScreenZeroCostOn: vi.fn(),
  decisionBriefDedupeOn: vi.fn(),
  markerAuthorsOn: vi.fn(),
  decisionCharterMatcherOn: vi.fn(),
  decisionUnreadableVerdictOn: vi.fn(),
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
  START_ADVISORS: "start-advisors",
  startAdvisors: vi.fn(),
  reportDefaultPages: vi.fn(),
  dryRunnerOf: vi.fn(),
  ledgerPortOf: vi.fn(),
}));
vi.mock("./decision-default-reads.js", () => ({
  readDueDecisions: vi.fn(),
  readOwnerStop: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
  ownerLogin: vi.fn(),
}));

const REASON = "The owner's hold all on #1923 stands.";

beforeEach(() => {
  vi.resetAllMocks();
  arrangeDefaults();
  vi.mocked(readOwnerStop).mockResolvedValue({ stopped: true, reason: REASON });
});

describe("decision default under the owner's stop", () => {
  it("says in its summary that a standing hold makes it decide and write nothing", () => {
    expect(command()?.summary).toContain(
      "with loop-owner-stop on, a standing owner hold all makes it decide and write nothing",
    );
  });

  it.each<[string, Record<string, boolean>]>([
    ["a real run", {}],
    ["a dry run", { "dry-run": true }],
  ])(
    "%s reads no decision, closes nothing and names the hold",
    async (_n, o) => {
      const { ctx, deps } = context(o);

      expect(await command()?.run(ctx)).toBe(0);

      expect(readOwnerStop).toHaveBeenCalledWith(ctx, REPO, OWNER);
      expect(readDueDecisions).not.toHaveBeenCalled();
      expect(defaultDecisions).not.toHaveBeenCalled();
      expect(printed(deps)).toBe(
        `Held: no decision takes its default. ${REASON}\n`,
      );
    },
  );

  it("prints one object with mode held under --json", async () => {
    const { ctx, deps } = context({}, true);

    await command()?.run(ctx);

    expect(JSON.parse(printed(deps))).toEqual({
      dryRun: false,
      mode: "held",
      reason: REASON,
      decisions: [],
      skipped: [],
    });
  });

  it("acts again once no hold stands", async () => {
    vi.mocked(readOwnerStop).mockResolvedValue({ stopped: false });
    const { ctx } = context();

    await command()?.run(ctx);

    expect(defaultDecisions).toHaveBeenCalledOnce();
  });

  it("refuses and runs nothing when the hold cannot be read", async () => {
    vi.mocked(readOwnerStop).mockResolvedValue({ error: "unreadable" });
    const { ctx, deps } = context();

    expect(await command()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith("unreadable\n");
    expect(defaultDecisions).not.toHaveBeenCalled();
  });
});
