import { beforeEach, describe, expect, it, vi } from "vitest";
import { decisionDefaultOn, defaultDecisions } from "../decision/index.js";
import { readDueDecisions, repoOf } from "./decision-default-reads.js";
import { ownerLogin } from "./poll-helpers.js";
import {
  arrangeDefaults,
  command,
  context,
} from "./decision-default-support.js";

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
  readOwnerStop: vi.fn(() => Promise.resolve({ stopped: false })),
  repoOf: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
  ownerLogin: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  arrangeDefaults();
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
