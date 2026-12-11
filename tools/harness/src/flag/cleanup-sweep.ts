import type { CommandContext } from "../runtime/index.js";
import { CLEANUP_TICKET_FLAG } from "./cleanup-ticket-activation.js";
import {
  createTicket,
  findPredecessor,
  findTicket,
} from "./cleanup-ticket-issue.js";
import { planCleanupSweep } from "./cleanup-sweep-plan.js";
import { LOCAL_ENVIRONMENT } from "./clearance.js";
import { parseManifest, readManifestText } from "./manifest.js";
import { FlagError } from "./overlay.js";
import type { Overlay } from "./overlay.js";
import type { Proof } from "./proof.js";

async function openTicketFor(
  context: CommandContext,
  base: string,
  flag: string,
): Promise<void> {
  const { deps } = context;
  const existing = await findTicket(context, base, flag);
  if (existing !== undefined) {
    deps.stderr(
      `skipped ${flag}: a cleanup ticket already exists, ${existing.url}\n`,
    );
    return;
  }
  const predecessor = await findPredecessor(context, base);
  const ticket = await createTicket(context, base, flag, predecessor);
  deps.stderr(`opened the cleanup ticket for ${flag}: ${ticket.url}\n`);
}

export async function sweepCleanupTickets(
  context: CommandContext,
  base: string,
  overlay: Overlay,
  rerunFlag: string,
  loadProofs: () => Promise<ReadonlyMap<string, Proof>>,
): Promise<void> {
  if (
    overlay.environment !== LOCAL_ENVIRONMENT ||
    overlay.features[CLEANUP_TICKET_FLAG] !== true
  ) {
    return;
  }
  const { deps } = context;
  const manifest = parseManifest(await readManifestText(deps.fs, base));
  const plan = planCleanupSweep({
    environment: overlay.environment,
    manifest,
    features: overlay.features,
    proofs: await loadProofs(),
  });
  for (const skip of plan.skipped) {
    deps.stderr(`skipped ${skip.flag}: ${skip.reason}\n`);
  }
  for (const flag of plan.candidates) {
    try {
      await openTicketFor(context, base, flag);
    } catch (error) {
      if (!(error instanceof FlagError)) {
        throw error;
      }
      deps.stderr(
        `warning: the cleanup sweep stopped before ${flag}: ${error.message} Run \`harness flag activate ${rerunFlag} --environment ${overlay.environment}\` again to open the rest.\n`,
      );
      return;
    }
  }
}
