import type { CommandContext } from "../runtime/index.js";
import {
  createTicket,
  findPredecessor,
  findTicket,
} from "./cleanup-ticket-issue.js";
import { LOCAL_ENVIRONMENT } from "./clearance.js";
import { parseManifest, readManifestText } from "./manifest.js";
import { FlagError } from "./overlay.js";
import type { Overlay } from "./overlay.js";

export const CLEANUP_TICKET_FLAG = "flag-cleanup-tickets";

async function isTicketKind(
  context: CommandContext,
  base: string,
  flag: string,
): Promise<boolean> {
  const manifest = parseManifest(await readManifestText(context.deps.fs, base));
  const entry = manifest.find((item) => item.name === flag);
  return entry !== undefined && entry.kind !== "environment";
}

function retryWarning(
  context: CommandContext,
  flag: string,
  environment: string,
  error: FlagError,
): void {
  context.deps.stderr(
    `warning: the cleanup ticket for ${flag} did not open. ${error.message} The activation stands. Run \`harness flag activate ${flag} --environment ${environment}\` again to open the ticket.\n`,
  );
}

export async function exitAfterCleanupTicket(
  context: CommandContext,
  base: string,
  flag: string,
  overlay: Overlay,
): Promise<number> {
  await openCleanupTicket(context, base, flag, overlay);
  return 0;
}

async function openCleanupTicket(
  context: CommandContext,
  base: string,
  flag: string,
  overlay: Overlay,
): Promise<void> {
  const { environment } = overlay;
  if (environment !== LOCAL_ENVIRONMENT) {
    return;
  }
  if (overlay.features[CLEANUP_TICKET_FLAG] !== true) {
    return;
  }
  if (!(await isTicketKind(context, base, flag))) {
    return;
  }
  try {
    if ((await findTicket(context, base, flag)) !== undefined) {
      return;
    }
    const predecessor = await findPredecessor(context, base);
    await createTicket(context, base, flag, predecessor);
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    retryWarning(context, flag, environment, error);
  }
}
