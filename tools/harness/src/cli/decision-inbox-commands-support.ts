// Fixtures and the arrangement every spec of `decision inbox` starts from (#2232, #2262): the ledger, the root, the
// inbox and digest text, the run's outcome, and the collaborators the command reads, each a vi.fn. Test support only:
// each spec mocks the modules the command imports, since vi.mock applies to the file that calls it.
import { vi } from "vitest";
import {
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

/** A run that rendered the inbox and the digest; written says whether it wrote them. */
export const ok = (written: boolean) => ({
  ok: true as const,
  run: { since: SINCE, inbox: INBOX, digest: DIGEST, held: [], written },
});

/**
 * The arrangement every spec starts from: a repository with an owner and an open ledger, the two-way check on,
 * the re-check off, no held lines, and a run that writes. Each spec calls it from its own beforeEach.
 */
export function arrangeDefaults(): void {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(decisionInboxRecheckOn).mockResolvedValue(false);
  vi.mocked(decisionInboxCounterOn).mockResolvedValue(false);
  vi.mocked(heldLines).mockReturnValue("");
  vi.mocked(runDecisionInbox).mockResolvedValue(ok(true));
}
