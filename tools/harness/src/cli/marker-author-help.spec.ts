import { describe, expect, it, vi } from "vitest";
import { approveCommand } from "./approve-commands.js";
import { decisionAnswerHelp } from "./decision-answer-help.js";
import { decisionApproveAllHelp } from "./decision-approve-all-help.js";
import { decisionDefaultHelp } from "./decision-default-help.js";
import { decisionInboxHelp } from "./decision-inbox-help.js";
import { askHelp } from "./decision-help.js";
import { postHelp } from "./decision-post-help.js";
import { activate } from "./guardrail-activate-commands.js";
import { promote } from "./guardrail-promote-commands.js";
import { flagAppHelp } from "./flag-app-help.js";
import { guardrailLedgerCommands } from "./guardrail-request-commands.js";
import { outcomeCommands } from "./outcome-commands.js";
import { resumeHelp } from "./plan-resume-help.js";
import { rankingAskHelp } from "./plan-ranking-ask-help.js";
import { rankingRecordHelp } from "./plan-ranking-record-help.js";
import { triageRunHelp } from "./triage-help.js";

const AFFECTED: ReadonlyArray<readonly [string, { readonly purpose: string }]> =
  [
    ["decision answer", decisionAnswerHelp],
    ["flag app", flagAppHelp],
    ["guardrail activate", activate.help],
    ["guardrail promote", promote.help],
    ["decision default", decisionDefaultHelp],
    ["decision inbox", decisionInboxHelp],
    ["decision approve-all", decisionApproveAllHelp],
    ["decision ask", askHelp],
    ["decision post", postHelp],
    ["triage run", triageRunHelp],
    ["approve", approveCommand.help],
    ["outcome record", outcomeCommands["record"]?.help ?? { purpose: "" }],
    ["plan resume", resumeHelp],
    ["plan ranking ask", rankingAskHelp],
    ["plan ranking record", rankingRecordHelp],
    [
      "guardrail request",
      guardrailLedgerCommands["request"]?.help ?? { purpose: "" },
    ],
  ];

vi.mock("../approve/index.js", () => ({}));
vi.mock("../decision/index.js", () => ({}));
vi.mock("../flag/index.js", () => ({}));
vi.mock("../flow/index.js", () => ({}));
vi.mock("../idea/index.js", () => ({}));
vi.mock("../judge/index.js", () => ({ UPSTREAM_RULE: "judge-upstream-gate" }));
vi.mock("../ledger/index.js", () => ({}));
vi.mock("../outcome/index.js", () => ({}));
vi.mock("../sender/index.js", () => ({}));
vi.mock("./approve-gh.js", async () => ({
  MARKER_AUTHORS_HELP: (await import("../marker-author/index.js"))
    .MARKER_AUTHORS_HELP,
}));
vi.mock("./judge-shared.js", () => ({}));
vi.mock("./ledger-commands.js", () => ({}));
vi.mock("./marker-author-reads.js", async () => ({
  MARKER_AUTHORS_HELP: (await import("../marker-author/index.js"))
    .MARKER_AUTHORS_HELP,
}));
vi.mock("./outcome-provenance.js", () => ({}));
vi.mock("./poll-helpers.js", () => ({}));
vi.mock("./flow-commands.js", () => ({}));

describe.each(AFFECTED)(
  "the %s help names marker-known-authors and its refusals",
  (_name, help) => {
    it("names the flag and the ADR that records it", () => {
      expect(help.purpose).toContain("marker-known-authors");
      expect(help.purpose).toContain("ADR 0220");
    });

    it("says a marker counts only from the owner's ownerLogin or a kore app account", () => {
      expect(help.purpose).toContain("ownerLogin");
      expect(help.purpose).toMatch(/kore app account/);
    });

    it("names the refusals: no ownerLogin set, and a comment whose author cannot be read", () => {
      expect(help.purpose).toMatch(/refuses when no ownerLogin is set/);
      expect(help.purpose).toMatch(/author cannot be read/);
    });
  },
);

const READS_OVERLAY_OR_ROOT: ReadonlyArray<
  readonly [string, { readonly purpose: string }]
> = [
  ["flag app", flagAppHelp],
  ["guardrail activate", activate.help],
  ["guardrail promote", promote.help],
];

describe.each(READS_OVERLAY_OR_ROOT)(
  "the %s help says its overlay and repo root refusals hold with the flag on or off",
  (_name, help) => {
    it("says a broken overlay or a missing repo root refuses with the flag on or off", () => {
      expect(help.purpose).toContain("with the flag on or off");
    });
  },
);
