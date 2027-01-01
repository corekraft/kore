import * as match from "./guard-process-kill-tables.js";
import type { Run } from "./guard-process-kill-tables.js";
import { bindings } from "./guard-process-kill-reader.js";
import type { ProcessTable } from "./guard-process-table.js";
import { block, warn, type Finding } from "./guard-verdict.js";

export function targets(args: string[]): string[] {
  const words = args.filter(
    (arg, i) =>
      !match.REDIRECT.test(arg) && !match.BARE_REDIRECT.test(args[i - 1] ?? ""),
  );
  const first = words[0] ?? "";
  const zero = first === "-s" && words[1] === "0";
  if (zero || match.SENDS_NOTHING.test(first)) {
    return [];
  }
  let at = 0;
  if (first === "-s" || first === "-n") {
    at = 2;
  } else if (first.startsWith("-") && first !== "--") {
    at = 1;
  }
  return words.slice(words[at] === "--" ? at + 1 : at);
}

const stop = (what: string): Finding =>
  block("process-kill-target", `${what} ${match.WAY}`);

const PARENT_TARGET = stop(
  "`kill` takes its target from a parent id that this command reads (`ps -o ppid`, `PPid` in /proc, `$PPID` or `pgrep -P`). A parent can be the user service of systemd, which holds the sessions, timers and writers of your user.",
);

type PidTarget = { kind: "pid"; pid: number; word: string; value: string };

type Target =
  { kind: "parent" } | PidTarget | { kind: "own" } | { kind: "unknown" };

export type Values = (name: string) => string[];

const noValues: Values = () => [];

const named = (typed: string, value: string): string =>
  typed === value ? typed : `${typed} (${value})`;

export const boundValues =
  (found: Run[]): Values =>
  (name) =>
    found
      .flatMap(bindings)
      .filter(([variable]) => variable === name)
      .map(([, value]) => value);

const OWN_SHELL_GROUP = "$$";

function resolve(word: string, values: Values, typed = word): Target[] {
  if (match.PARENT_READ.test(word)) {
    return [{ kind: "parent" }];
  }
  if (/^[+-]?\d+$/.test(word)) {
    return [{ kind: "pid", pid: Number(word), word: typed, value: word }];
  }
  const sign = /^-[^-]/.test(word) ? "-" : "";
  const bare = word.slice(sign.length);
  const own =
    sign === ""
      ? match.PROCESS_ID.test(bare) || match.PID_FILE.test(bare)
      : bare === OWN_SHELL_GROUP;
  if (own) {
    return [{ kind: "own" }];
  }
  const name = match.VARIABLE.exec(bare)?.[1];
  const bound = name === undefined ? [] : values(name);
  return bound.length === 0
    ? [{ kind: "unknown" }]
    : bound.flatMap((value) => resolve(sign + value, noValues, typed));
}

function pidFinding(target: PidTarget, table: ProcessTable): Finding {
  const { pid, word, value } = target;
  const targetName = named(word, value);
  if (pid === 0) {
    return stop(
      `\`kill\` with the target ${targetName} sends the signal to every process in the group of this shell, which can hold the sessions of other lanes.`,
    );
  }
  if (pid === -1) {
    return stop(
      `\`kill\` with the target ${targetName} stops every process of your user, which holds the sessions, timers and writers of all lanes.`,
    );
  }
  const id = Math.abs(pid);
  const subject = pid < 0 ? `the group of pid ${id}` : `pid ${id}`;
  if (id === 1) {
    return stop(
      `\`kill\` with the target ${targetName} stops pid 1, the init of the host, which holds every session, timer and writer.`,
    );
  }
  if (table.nameOf(id) === "systemd") {
    return stop(
      `\`kill\` with the target ${targetName} stops ${subject}, which is systemd and holds the sessions, timers and writers of your user.`,
    );
  }
  if (table.ancestorsOfSession().includes(id)) {
    return stop(
      `\`kill\` with the target ${targetName} stops ${subject}, an ancestor of this session, so it stops this session and the sessions above it.`,
    );
  }
  return null;
}

function targetFinding(target: Target, table: ProcessTable): Finding {
  if (target.kind === "parent") {
    return PARENT_TARGET;
  }
  if (target.kind === "pid") {
    return pidFinding(target, table);
  }
  return null;
}

const killTargets = (found: Run[]): string[] =>
  found.flatMap((run) =>
    run.name === "kill" && !run.xargs ? targets(run.args) : [],
  );

export function killFinding(
  found: Run[],
  command: string,
  values: Values,
  table: ProcessTable,
): Finding {
  if (
    found.some((run) => run.name === "kill" && run.xargs) &&
    match.PARENT_READ.test(command)
  ) {
    return PARENT_TARGET;
  }
  for (const word of killTargets(found)) {
    for (const target of resolve(word, values)) {
      const finding = targetFinding(target, table);
      if (finding !== null) {
        return finding;
      }
    }
  }
  return null;
}

const STOP_VERBS = new Set([
  "stop",
  "kill",
  "restart",
  "try-restart",
  "isolate",
]);

const stopsUnit = (word: string): boolean => STOP_VERBS.has(word);

const stopVerb = (args: string[]): string | undefined => args.find(stopsUnit);

function namesOf(
  word: string,
  values: Values,
): { typed: string; value: string }[] {
  const name = match.VARIABLE.exec(word)?.[1];
  return name === undefined
    ? [{ typed: word, value: word }]
    : values(name).map((value) => ({ typed: word, value }));
}

const sessionUnit = (args: string[], values: Values): string | undefined => {
  for (const word of args) {
    for (const { typed, value } of namesOf(word, values)) {
      if (match.SESSION_UNIT.test(value)) {
        return named(typed, value);
      }
    }
  }
  return undefined;
};

export function serviceFinding(found: Run[], values: Values): Finding {
  for (const run of found) {
    if (run.name === "systemctl") {
      const user = run.args.includes("--user");
      if (user && run.args.includes("exit")) {
        return stop(
          "`systemctl` with `--user` and the verb exit ends the user service of systemd, which holds the sessions, timers and writers of your user.",
        );
      }
      const verb = stopVerb(run.args);
      const unit = sessionUnit(run.args, values);
      if (verb !== undefined && unit !== undefined) {
        return stop(
          `\`systemctl\` with the verb ${verb} and the unit ${unit} stops a unit that holds the sessions of your user.`,
        );
      }
    }
    if (run.name === "loginctl") {
      const verb = run.args.find((arg) => match.LOGIN_KILLS.test(arg));
      if (verb !== undefined) {
        return stop(
          `\`loginctl\` with the verb ${verb} ends login sessions and the processes in them, which other lanes can share.`,
        );
      }
    }
  }
  return null;
}

type UnitStop = { verb: string; unit: string };

const unitStops = (found: Run[]): UnitStop[] =>
  found.flatMap((run) => {
    if (run.name !== "systemctl") {
      return [];
    }
    const verb = stopVerb(run.args);
    if (verb === undefined) {
      return [];
    }
    return run.args.map((unit) => ({ verb, unit }));
  });

const unset = (word: string, values: Values): boolean => {
  const name = match.VARIABLE.exec(word)?.[1];
  return name !== undefined && values(name).length === 0;
};

const unitWarning = ({ verb, unit }: UnitStop): Finding =>
  warn(
    "process-kill-target",
    `\`systemctl\` with the verb ${verb} and the unit ${unit} names a unit that this command does not set, so the guard cannot check it. Write the name of the unit in the command, so that the guard can check it.`,
  );

export function unresolvedWarning(found: Run[], values: Values): Finding {
  const word = killTargets(found).find((target) =>
    resolve(target, values).some((resolved) => resolved.kind === "unknown"),
  );
  if (word !== undefined) {
    return warn(
      "process-kill-target",
      `\`kill\` with the target ${word} names a pid that this command does not set, so the guard cannot check it. Run \`kill <pid>\` only with a pid that you started and whose command line you just read.`,
    );
  }
  const unbound = unitStops(found).find(({ unit }) => unset(unit, values));
  return unbound === undefined ? null : unitWarning(unbound);
}
