import { describe, expect, it, vi } from "vitest";
import * as barrel from "./index.js";
import { pollGithub } from "./github-poll.js";
import { pollSignals } from "./github-signals.js";

vi.mock("./github-poll.js");
vi.mock("./github-signals.js");
vi.mock("./github-owner-actions.js", () => ({
  APPROVED_MARKER: "a",
  REFUSED_MARKER: "r",
}));
vi.mock("./ledger.js");
vi.mock("./schema.js");

describe("the ledger barrel", () => {
  it("exposes the domain's public names, and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "APPROVED_MARKER",
      "ArchiveError",
      "BudgetSpent",
      "COMMAND_OWNED_KINDS",
      "DECISION_ROUTE_SIGNALS",
      "DEFAULT_DECISION",
      "DEFAULT_LEDGER",
      "EFFORTS",
      "HANDOVER_REASONS",
      "KINDS",
      "Ledger",
      "LedgerPin",
      "MAX_RULE_LABELS",
      "OWNER_ITEMS_ISSUE",
      "POLLER_KINDS",
      "REFUSED_MARKER",
      "RULE_LABEL_LENGTH",
      "SEND_BACK_CATEGORIES",
      "SOURCES",
      "archiveName",
      "archiveTools",
      "checkOutcome",
      "classifyDecisionReply",
      "copyStageLedger",
      "decisionOverturnEvents",
      "decodeEntry",
      "encodeEntry",
      "firstIdeaStateChange",
      "followTerminals",
      "formatCharts",
      "ghJson",
      "ghList",
      "ghPages",
      "ghPagesUpTo",
      "hasOpenBackground",
      "hasOpenQuestion",
      "historyText",
      "ideaStates",
      "isName",
      "isTaggedComment",
      "isTimestamp",
      "lastReadings",
      "overturnEvents",
      "parseCharts",
      "parseCutoff",
      "parseEvent",
      "planTerminals",
      "pollAttemptPath",
      "pollBudget",
      "pollEvery",
      "pollGithub",
      "pollReadCache",
      "pollSignals",
      "readCachePath",
      "readSharedPollStamp",
      "recordStageChanged",
      "repositoryGraphql",
      "restoreArchive",
      "underReserve",
      "writePollStamp",
    ]);
  });

  it("re-exports the pollers as the units' own functions, not copies", () => {
    expect(barrel.pollGithub).toBe(pollGithub);
    expect(barrel.pollSignals).toBe(pollSignals);
  });
});
