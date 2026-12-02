import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";

export const TICKET_FLAG = "tick-ticket-queue";

export function ticketFlagOn(fs: FileSystem, root: string): Promise<boolean> {
  return localFlagOn(fs, root, TICKET_FLAG);
}
