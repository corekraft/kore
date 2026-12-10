import { environments, readOverlay } from "../flag/index.js";
import {
  buildReport,
  mergedSessions,
  type MergedSessions,
  type Span,
} from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { LIGHT_PATH_FLAG } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";

type ReportOptions = Parameters<typeof buildReport>[1];

const LOCAL = "local";

export async function lightPathOn({ deps }: CommandContext): Promise<boolean> {
  const root = await deps.root().catch(() => undefined);
  if (
    root === undefined ||
    !(await environments(deps.fs, root)).includes(LOCAL)
  ) {
    return false;
  }
  const overlay = await readOverlay(deps.fs, root, LOCAL);
  return overlay.features[LIGHT_PATH_FLAG] === true;
}

function activeSecondsIn(events: LedgerEvent[], options: ReportOptions) {
  return ([since, until]: Span): number => {
    const bounds = {
      ...(Number.isFinite(since) ? { since: new Date(since) } : {}),
      ...(Number.isFinite(until) ? { until: new Date(until) } : {}),
    };
    return buildReport(events, { ...options, ...bounds }).stages.reduce(
      (total, stage) => total + stage.activeSeconds,
      0,
    );
  };
}

export async function mergedSessionsReport(
  context: CommandContext,
  events: LedgerEvent[],
  options: ReportOptions,
): Promise<{ mergedSessions?: MergedSessions }> {
  const splitAt = options.splitAt;
  if (splitAt === undefined || !(await lightPathOn(context))) {
    return {};
  }
  const { ideas: _ideas, ...all } = options;
  return {
    mergedSessions: mergedSessions(
      events,
      { ...all, splitAt },
      activeSecondsIn(events, all),
    ),
  };
}
