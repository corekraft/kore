// `lanes sync`'s next-lead line (plan 18 Step 6, #2234): the one product lead the coordinator starts next,
// and the running topic lanes to stop. It reads the ready product lanes, the live hc terminals, the host's
// load and the saved Herdr spaces, then asks the planner. It starts and stops nothing: a proposal only, and a
// read that fails is reported, never guessed.
import {
  LEAD_LOAD_LIMIT,
  laneOf,
  leadTerminalOf,
  proposeLead,
  type LeadInput,
  type LeadProposal,
  type LeadStart,
} from "../lanes/index.js";
import {
  GraphBuildError,
  GraphReadError,
  RankingError,
} from "../plan/index.js";
import {
  CommandError,
  type CliDeps,
  type CommandContext,
} from "../runtime/index.js";
import { hcMessage, terminalsFor } from "../session/index.js";
import { readyLanesOf } from "./lanes-next-lead-ready.js";
import type { OpenGraph } from "./lanes-graph.js";
import { QueueError } from "./queue-error.js";

/** The report `lanes sync` prints: the planner's proposal, or the reason it could not run. */
export type LeadReport = LeadProposal | { readonly error: string };

/** A running topic lane's terminal, named as `~/lanes/relaunch.sh` names a lane's. */
const TOPIC_TERMINAL = /^lane-(plan18-.+)$/;
/** A running product lane's lead terminal, named the same way. */
const PRODUCT_TERMINAL = /^lane-(product-.+)$/;
const HEAD = "Next product lead";

/** The lanes with a live lead terminal whose name matches the pattern: the lane is the pattern's first group. */
function lanesRunning(live: ReadonlySet<string>, pattern: RegExp): Set<string> {
  return new Set(
    [...live].flatMap((name) => {
      const lane = pattern.exec(name)?.[1];
      return lane === undefined ? [] : [lane];
    }),
  );
}

/** Whether a lane's Herdr space is saved: its file under the home directory names an id. */
async function savedSpace(
  deps: Pick<CliDeps, "env" | "fs">,
  lane: string,
): Promise<boolean> {
  const home = deps.env.HOME;
  if (home === undefined) {
    return false;
  }
  const file = `${home}/lanes/spaces/${leadTerminalOf(lane)}`;
  if (!(await deps.fs.exists(file))) {
    return false;
  }
  return (await deps.fs.readFile(file)).trim() !== "";
}

async function leadOf(
  context: CommandContext,
  open: OpenGraph,
): Promise<LeadReport> {
  const { deps } = context;
  const listed = await terminalsFor(deps).list();
  if ("error" in listed) {
    return {
      error: `hc cannot list its terminals, so no lead is known: ${hcMessage(listed)}. Nothing is proposed.`,
    };
  }
  if ("error" in open) {
    return { error: open.error };
  }
  const live = new Set(
    listed.flatMap((terminal) =>
      terminal.state === "live" && terminal.name !== undefined
        ? [terminal.name]
        : [],
    ),
  );
  const { issues, lanes, top } = await readyLanesOf(
    context,
    await deps.root(),
    open.issues,
  );
  const leads = new Set(lanes.filter((lane) => live.has(leadTerminalOf(lane))));
  const saved = await Promise.all(
    lanes.map(async (lane) => ({ lane, ok: await savedSpace(deps, lane) })),
  );
  const input: LeadInput = {
    lanes,
    ...(top === undefined ? {} : { top }),
    leads,
    spaces: new Set(saved.filter((s) => s.ok).map((s) => s.lane)),
    load: deps.hostLoad?.oneMinute() ?? Number.POSITIVE_INFINITY,
    topics: new Map(
      [...lanesRunning(live, TOPIC_TERMINAL)].map((topic) => [
        topic,
        issues.filter((issue) => laneOf(issue.number, issue.labels) === topic)
          .length,
      ]),
    ),
    productLeads: lanesRunning(live, PRODUCT_TERMINAL),
  };
  return proposeLead(input);
}

/**
 * The next-lead report for one `lanes sync` pass, from the open graph the pass read (`open`). An expected failure
 * (hc cannot list, GitHub or bd refused a read, the graph or ranking cannot be built) comes back as its reason;
 * anything else is a bug and propagates.
 */
export async function leadReportOf(
  context: CommandContext,
  open: OpenGraph,
): Promise<LeadReport> {
  try {
    return await leadOf(context, open);
  } catch (error) {
    if (
      error instanceof CommandError ||
      error instanceof QueueError ||
      error instanceof GraphReadError ||
      error instanceof GraphBuildError ||
      error instanceof RankingError
    ) {
      return { error: error.message };
    }
    throw error;
  }
}

const loadText = (load: number): string =>
  Number.isFinite(load) ? load.toFixed(2) : "unknown";

function startLine(start: LeadStart): string {
  if (start.next === "none") {
    return `${HEAD}: none; ${start.reason}.`;
  }
  if (start.next === "wait") {
    return `${HEAD}: wait; ${start.lane} is next, but the 1-minute load is ${loadText(start.load)} (${LEAD_LOAD_LIMIT} or more pauses starts). Nothing is proposed this pass.`;
  }
  if (start.next === "space") {
    return `${HEAD}: ${start.lane}, but it has no saved Herdr space. Make one from the Mac (herdr-app do space.new --machine kore-agents) and save its id at ${start.space}. Nothing is proposed this pass.`;
  }
  return `${HEAD}: ${start.lane}, in the space saved at ${start.space}. A proposal only: nothing is started.`;
}

function stopLine(stop: readonly string[]): string {
  if (stop.length === 0) {
    return "Topic lanes to stop: none.";
  }
  const terminals = stop.map(leadTerminalOf).join(", ");
  return `Topic lanes to stop: ${terminals}; every item each held is labelled for a product and picked up.`;
}

function productStopLine(stopLeads: readonly string[]): string {
  if (stopLeads.length === 0) {
    return "Product leads to stop: none.";
  }
  const terminals = stopLeads.map(leadTerminalOf).join(", ");
  return `Product leads to stop: ${terminals}; each has no ready work left. A proposal only: nothing is stopped.`;
}

/** The next-lead report as text: its one start line, the topic lanes to stop, then the product leads to stop; or the reason it could not run. */
export function renderLead(report: LeadReport): string {
  if ("error" in report) {
    return `${HEAD}: could not run: ${report.error}\n`;
  }
  return `${startLine(report.start)}\n${stopLine(report.stop)}\n${productStopLine(report.stopLeads)}\n`;
}
