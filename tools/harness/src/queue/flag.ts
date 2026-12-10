import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const TICKET_QUEUE_FLAG = "tick-ticket-queue";

const ENVIRONMENT = "local";

export const FACTORY_BUDGET_FLAG = "lane-factory-budget";

export const CRITICAL_ORDER_FLAG = "lane-critical-path-order";

export const VERDICT_CARRY_FLAG = "verdict-carry";

export const ticketQueueOn = (fs: FileSystem, root: string) =>
  localFlagOn(fs, root, TICKET_QUEUE_FLAG);

export const factoryBudgetOn = (fs: FileSystem, root: string) =>
  localFlagOn(fs, root, FACTORY_BUDGET_FLAG);

export const criticalOrderOn = (fs: FileSystem, root: string) =>
  localFlagOn(fs, root, CRITICAL_ORDER_FLAG);

export const verdictCarryOn = (fs: FileSystem, root: string) =>
  localFlagOn(fs, root, VERDICT_CARRY_FLAG);

async function localFlagOn(
  fs: FileSystem,
  root: string,
  flag: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[flag] === true;
}
