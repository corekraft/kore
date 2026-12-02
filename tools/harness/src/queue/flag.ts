import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const TICKET_QUEUE_FLAG = "tick-ticket-queue";

const ENVIRONMENT = "local";

export async function ticketQueueOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[TICKET_QUEUE_FLAG] === true;
}
