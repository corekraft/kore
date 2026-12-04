import { vi } from "vitest";
import {
  decisionBriefDedupeOn,
  decisionInboxCounterOn,
  decisionInboxRecheckOn,
  decisionTwoWayCheckOn,
  heldLines,
  runDecisionInbox,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import {
  DIGEST,
  OWNER,
  REPO,
  SINCE,
} from "./decision-two-way-digest-support.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

export const ROOT = "/repo";
export const LEDGER = { list: vi.fn() };
export const INBOX = "Open owner decisions: 1";
export const WRITTEN =
  "Wrote the decision inbox and the two-way digest into the owner-items issue.\n";
export const DRY_RUN = "Dry run: nothing written.\n";

export const ok = (written: boolean) => ({
  ok: true as const,
  run: { since: SINCE, inbox: INBOX, digest: DIGEST, held: [], written },
});

export function arrangeDefaults(): void {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(decisionInboxRecheckOn).mockResolvedValue(false);
  vi.mocked(decisionInboxCounterOn).mockResolvedValue(false);
  vi.mocked(decisionBriefDedupeOn).mockResolvedValue(false);
  vi.mocked(heldLines).mockReturnValue("");
  vi.mocked(runDecisionInbox).mockResolvedValue(ok(true));
}
