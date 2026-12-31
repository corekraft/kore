import * as match from "./guard-process-kill-tables.js";
import type { Run } from "./guard-process-kill-tables.js";
import { bindings, runs } from "./guard-process-kill-reader.js";
import {
  boundValues,
  killFinding,
  serviceFinding,
  targets,
  unresolvedWarning,
  type Values,
} from "./guard-process-kill-target.js";
import { procfsTable, type ProcessTable } from "./guard-process-table.js";
import { block, type Finding } from "./guard-verdict.js";

const PROCFS = procfsTable();

const SIGNAL_PROGRAMS = new Set(["kill", "systemctl", "loginctl"]);

const isSignal = ({ name }: Run): boolean => SIGNAL_PROGRAMS.has(name);

const namesOne = (value: string): boolean =>
  match.PROCESS_ID.test(value) || match.PID_FILE.test(value);

function namedBy(found: Run[]): (target: string) => boolean {
  const bound = new Map<string, boolean>();
  for (const [variable, value] of found.flatMap(bindings)) {
    bound.set(variable, (bound.get(variable) ?? true) && namesOne(value));
  }
  return (target) =>
    namesOne(target) ||
    bound.get(match.VARIABLE.exec(target)?.[1] ?? "") === true;
}

const searches = ({ name, args }: Run): boolean =>
  match.SEARCHES.has(name) &&
  !(name === "ps" && args.some((arg) => arg === "-p" || arg === "--pid"));

const killsUnnamed =
  (named: (target: string) => boolean) =>
  ({ name, args, xargs }: Run): boolean =>
    name === "kill" &&
    ((xargs && targets([...args, "{}"]).length > 0) ||
      !targets(args).every(named));

const killsEvery = ({ name, args }: Run): boolean =>
  name === "kill" &&
  targets(args).some((target) => match.EVERY_PROCESS.test(target));

const stopsByName = ({ name, args }: Run): string | undefined => {
  if (match.BY_NAME.has(name)) {
    return `\`${name}\` stops each process that matches`;
  }
  return name === "fuser" && args.some((arg) => match.FUSER_KILLS.test(arg))
    ? "`fuser -k` stops each process that holds the file or port"
    : undefined;
};

const refusal = (what: string, run: string): Finding =>
  block(
    "process-kill",
    `${what}, also the sessions of other lanes. ` +
      `${match.ADVICE}${run}. If you do not know the pid, ask your lead.`,
  );

function unnamedFinding(found: Run[]): Finding {
  return found.some(searches) && found.some(killsUnnamed(namedBy(found)))
    ? refusal(
        "This `kill` has a target that is not proven to be your pid, in a command that runs a process search, so it can stop each process that matches",
        ", in its own command, with no process search",
      )
    : null;
}

function mainRefusal(found: Run[]): Finding {
  const byName = found.map(stopsByName).find((what) => what !== undefined);
  if (byName !== undefined) {
    return refusal(byName, match.OWN_PID);
  }
  if (found.some(killsEvery)) {
    return refusal(
      "`kill` with the target -1 stops every process of your user",
      match.OWN_PID,
    );
  }
  return unnamedFinding(found);
}

const readPath = (error: unknown): string | undefined => {
  const path = (error as { path?: unknown } | null)?.path;
  return typeof path === "string" ? path : undefined;
};

const readFailure = (error: unknown, path: string): Finding => {
  const code = (error as { code?: unknown } | null)?.code;
  const reason = typeof code === "string" ? code : "unknown";
  return block(
    "process-kill-target",
    `The guard cannot read \`${path}\` (${reason}), so it fails closed on this pid. ${match.WAY}`,
  );
};

function targetRefusal(
  found: Run[],
  command: string,
  table: ProcessTable,
): Finding {
  if (!found.some(isSignal)) {
    return null;
  }
  const values: Values = boundValues(found);
  try {
    return (
      killFinding(found, command, values, table) ??
      serviceFinding(found, values)
    );
  } catch (error) {
    const path = readPath(error);
    if (path === undefined) {
      throw error;
    }
    return readFailure(error, path);
  }
}

export function processKillWarning(command: string): Finding {
  const found = runs(command);
  return found.some(isSignal)
    ? unresolvedWarning(found, boundValues(found))
    : null;
}

export function processKill(
  command: string,
  table: ProcessTable = PROCFS,
): { refusal: Finding; target: Finding; warning: Finding } {
  const found = runs(command);
  return {
    refusal: mainRefusal(found),
    target: targetRefusal(found, command, table),
    warning: found.some(isSignal)
      ? unresolvedWarning(found, boundValues(found))
      : null,
  };
}

export function checkProcessKill(command: string): Finding {
  return mainRefusal(runs(command));
}

export function checkProcessKillTarget(
  command: string,
  table: ProcessTable = PROCFS,
): Finding {
  const found = runs(command);
  return targetRefusal(found, command, table);
}
