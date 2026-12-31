import * as match from "./guard-process-kill-tables.js";
import type { Program, Run } from "./guard-process-kill-tables.js";
import { bindings, runs } from "./guard-process-kill-reader.js";
import { block, type Finding } from "./guard-verdict.js";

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

const searches = ({ name, args }: Program): boolean =>
  match.SEARCHES.has(name) &&
  !(name === "ps" && args.some((arg) => arg === "-p" || arg === "--pid"));

function targets(args: string[]): string[] {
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

const killsUnnamed =
  (named: (target: string) => boolean) =>
  ({ name, args, xargs }: Program): boolean =>
    name === "kill" &&
    ((xargs && targets([...args, "{}"]).length > 0) ||
      !targets(args).every(named));

const killsEvery = ({ name, args }: Program): boolean =>
  name === "kill" &&
  targets(args).some((target) => match.EVERY_PROCESS.test(target));

const stopsByName = ({ name, args }: Program): string | undefined => {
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

export function checkProcessKill(command: string): Finding {
  const found = runs(command);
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
  return found.some(searches) && found.some(killsUnnamed(namedBy(found)))
    ? refusal(
        "This `kill` has a target that is not proven to be your pid, in a command that runs a process search, so it can stop each process that matches",
        ", in its own command, with no process search",
      )
    : null;
}
