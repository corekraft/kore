import { FlagError } from "../flag/index.js";
import {
  activePlans,
  listItems,
  nextStep,
  openCounts,
  openItems,
  upcomingSteps,
} from "../plan/index.js";
import { GUARD_ROLES } from "./guard-roles.js";
import { lastRetrospective, MarkerError, PLANS_DIR } from "./retro-scan.js";

const RETRO_AFTER_SESSIONS = 5;

export const RESULT_SUMMARY_LINE =
  "A finished session's result summary is read with `harness session wait <name>`, not a read of its terminal; see `harness session wait --help` for how to print it.";

export const MAIN_SESSION_WAIT_LINE =
  "Wait for CI or a session's result with `harness harness wait` in the background, not with sleep, until or seq loops: it returns when the first settles; see `harness harness wait --help` for its flags.";

export const SIGNED_SEND_LINE =
  "Message a session with `harness session send <name>`, not a raw hc send: it confirms delivery and records the event; see `harness session send --help` for its flags.";

const NO_PLAN_BRIEF = new Set<string>(
  GUARD_ROLES.filter((role) => role !== "orchestrator"),
);

export interface JournalEntry {
  kind?: unknown;
  op?: unknown;
  command?: unknown;
  ts?: unknown;
  outcome?: unknown;
  error?: unknown;
}

export interface ContextDeps {
  readAgents(): Promise<string>;
  readPlans(): Promise<Record<string, string>>;
  readJournals(): Promise<Record<string, JournalEntry[]>>;
  sessionsSince(
    date: string | null,
    current: string | undefined,
  ): Promise<number>;
  paneResultSummaryOn(): Promise<boolean>;
  signedMainSendsOn(): Promise<boolean>;
  mainSessionWaitOn(): Promise<boolean>;
}

export interface SessionEvent {
  source?: unknown;
  session_id?: unknown;
  agent_type?: unknown;
}

export function rules(agentsMarkdown: string): string[] {
  return listItems(agentsMarkdown).map((item) => item.text);
}

interface Operation {
  command: unknown;
  ts: unknown;
  outcome: unknown;
  error: unknown;
}

function lastOperation(entries: readonly JournalEntry[]): Operation | null {
  const start = entries.findLast((entry) => entry.kind === "start");
  if (!start) {
    return null;
  }
  const end = entries.findLast(
    (entry) => entry.kind === "end" && entry.op === start.op,
  );
  return {
    command: start.command,
    ts: start.ts,
    outcome: end?.outcome ?? null,
    error: end?.error,
  };
}

const show = (value: unknown): string =>
  typeof value === "string" || typeof value === "number"
    ? String(value)
    : (JSON.stringify(value) ?? "");

function environmentLines(
  journals: Readonly<Record<string, readonly JournalEntry[]>>,
): string[] {
  const lines: string[] = [];
  for (const environment of Object.keys(journals).sort()) {
    const last = lastOperation(journals[environment] ?? []);
    if (!last) {
      continue;
    }
    const date = show(last.ts).slice(0, 10);
    const label = `Environment ${environment}: last operation \`${show(last.command)}\``;
    if (last.outcome === null) {
      lines.push(
        `${label} was interrupted (started ${date}, no end recorded).`,
      );
    } else if (last.outcome === "failed") {
      const reason = last.error ? `: ${show(last.error)}` : "";
      lines.push(`${label} failed on ${date}${reason}.`);
    } else {
      lines.push(`${label} ${show(last.outcome)} on ${date}.`);
    }
  }
  return lines;
}

function givesPlanBrief(event: SessionEvent): boolean {
  return (
    typeof event.agent_type !== "string" || !NO_PLAN_BRIEF.has(event.agent_type)
  );
}

function isMainSession(event: SessionEvent): boolean {
  return typeof event.agent_type !== "string" || event.agent_type === "";
}

async function mainSessionLines(
  event: SessionEvent,
  flagOn: () => Promise<boolean>,
  line: string,
): Promise<string[]> {
  if (!isMainSession(event)) {
    return [];
  }
  try {
    return (await flagOn()) ? [line] : [];
  } catch (error) {
    if (error instanceof FlagError) {
      return [`Warning: ${error.message}`];
    }
    throw error;
  }
}

function planLines(plans: Readonly<Record<string, string>>): string[] {
  const lines: string[] = [];
  for (const plan of activePlans(plans)) {
    const markdown = plans[plan] ?? "";
    lines.push(`Session brief from ${PLANS_DIR}/${plan}:`);
    const counts = openCounts(markdown)
      .map(({ step, count }) => `${step} (${count})`)
      .join(", ");
    if (counts) {
      lines.push(`Open items: ${counts}.`);
    }
    const next = nextStep(markdown);
    if (next) {
      lines.push(`Next (${next.step}): ${next.text}`);
    }
    const upcoming = upcomingSteps(markdown);
    if (upcoming.length > 0) {
      lines.push(`Upcoming: ${upcoming.join("; ")}.`);
    }
  }
  return lines;
}

export async function brief(
  event: SessionEvent,
  deps: ContextDeps,
): Promise<string> {
  const plans = await deps.readPlans();
  const lines: string[] = givesPlanBrief(event) ? planLines(plans) : [];
  lines.push(
    ...(await mainSessionLines(
      event,
      () => deps.paneResultSummaryOn(),
      RESULT_SUMMARY_LINE,
    )),
  );
  lines.push(
    ...(await mainSessionLines(
      event,
      () => deps.signedMainSendsOn(),
      SIGNED_SEND_LINE,
    )),
  );
  lines.push(
    ...(await mainSessionLines(
      event,
      () => deps.mainSessionWaitOn(),
      MAIN_SESSION_WAIT_LINE,
    )),
  );
  lines.push(...environmentLines(await deps.readJournals()));
  const reminder = await retroLine(event, plans, deps);
  if (reminder !== null) {
    lines.push(reminder);
  }
  return lines.join("\n");
}

async function retroLine(
  event: SessionEvent,
  plans: Readonly<Record<string, string>>,
  deps: ContextDeps,
): Promise<string | null> {
  let since: string | null;
  try {
    since = lastRetrospective(plans);
  } catch (error) {
    if (error instanceof MarkerError) {
      return `Warning: ${error.message}`;
    }
    throw error;
  }
  const id =
    typeof event.session_id === "string" ? event.session_id : undefined;
  const sessions = await deps.sessionsSince(since, id);
  if (sessions < RETRO_AFTER_SESSIONS) {
    return null;
  }
  return since
    ? `${sessions} sessions since the last retrospective (${since}); run /retro.`
    : `${sessions} sessions without a recorded retrospective; run /retro.`;
}

export async function restore(
  event: SessionEvent,
  deps: ContextDeps,
): Promise<string> {
  if (event.source === "startup" || event.source === "clear") {
    return brief(event, deps);
  }
  if (event.source !== "compact") {
    return "";
  }
  const sections = [
    "Context was compacted. Keep applying these AGENTS.md rules; hooks check only the parts marked Enforced or Audited:",
    ...rules(await deps.readAgents()),
  ];
  const plans = await deps.readPlans();
  for (const plan of activePlans(plans)) {
    sections.push(
      "",
      `Open plan items in ${PLANS_DIR}/${plan}:`,
      ...openItems(plans[plan] ?? ""),
    );
  }
  return sections.join("\n");
}
