import { describe, expect, it } from "vitest";
import { approveCommand } from "./approve-commands.js";
import { decisionAnswerHelp } from "./decision-answer-help.js";
import { decisionApproveAllHelp } from "./decision-approve-all-help.js";
import { decisionDefaultHelp } from "./decision-default-help.js";
import { decisionInboxHelp } from "./decision-inbox-help.js";
import { askHelp } from "./decision-help.js";
import { postHelp } from "./decision-post-help.js";
import { guardrailLedgerCommands } from "./guardrail-request-commands.js";
import { outcomeCommands } from "./outcome-commands.js";
import { resumeHelp } from "./plan-resume-help.js";
import { rankingAskHelp } from "./plan-ranking-ask-help.js";
import { rankingRecordHelp } from "./plan-ranking-record-help.js";
import { triageRunHelp } from "./triage-help.js";

const AFFECTED: ReadonlyArray<readonly [string, { readonly purpose: string }]> =
  [
    ["decision answer", decisionAnswerHelp],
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
