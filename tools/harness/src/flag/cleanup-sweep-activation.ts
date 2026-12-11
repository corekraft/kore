import { IdeaRepository } from "../idea/index.js";
import type { CommandContext } from "../runtime/index.js";
import { exitAfterCleanupTicket } from "./cleanup-ticket-activation.js";
import { sweepCleanupTickets } from "./cleanup-sweep.js";
import type { Overlay } from "./overlay.js";
import { recordedProofs } from "./proof.js";
import { proofEnvironments } from "./proof-names-switch.js";
import type { ReleaseLock } from "./release-lock.js";

export async function exitAfterActivation(
  context: CommandContext,
  base: string,
  flag: string,
  overlay: Overlay,
  loadRelease: () => Promise<ReleaseLock | undefined>,
): Promise<number> {
  const code = await exitAfterCleanupTicket(context, base, flag, overlay);
  if (overlay.features[flag] === true) {
    await sweepCleanupTickets(context, base, overlay, flag, async () =>
      recordedProofs(
        new IdeaRepository(context.deps.fs, context.deps.clock, base),
        await proofEnvironments(context.deps.fs, base, overlay),
        await loadRelease(),
        overlay.production === true,
      ),
    );
  }
  return code;
}
