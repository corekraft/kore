import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import type {
  CliDeps,
  FileSystem,
  ProcessEntry,
  ProcessTable,
  StartValues,
} from "../runtime/index.js";
import { NAME_VARIABLE, ROLE_VARIABLE } from "../sender/index.js";
import { JudgeError } from "./errors.js";
import { localFlagOn } from "./self-change-flag.js";

export const JUDGE_ROLE_FLAG = "judge-role-check";
const JUDGE_ROLES: readonly string[] = ["judge"];

export type JudgeAct = "merge" | "approve" | "send back";

type Deps = Pick<
  CliDeps,
  "fs" | "clock" | "ids" | "bundleUrl" | "processes" | "cwd"
>;

const CLAUDE = "claude";

function isClaude({ name, program }: ProcessEntry): boolean {
  const file = basename(program?.replace(/ \(deleted\)$/, "") ?? "");
  return name === CLAUDE || file === CLAUDE;
}

async function claudeStartsAbove(
  table: ProcessTable,
): Promise<(StartValues | undefined)[] | undefined> {
  const own = await table.entry(table.pid);
  if (own === undefined) {
    return undefined;
  }
  const starts: (StartValues | undefined)[] = [];
  const seen = new Set<number>();
  let pid = own.parent;
  while (pid !== 0) {
    const entry = seen.has(pid) ? undefined : await table.entry(pid);
    if (entry === undefined) {
      return undefined;
    }
    seen.add(pid);
    if (isClaude(entry)) {
      starts.push(await table.startValues(pid, [ROLE_VARIABLE, NAME_VARIABLE]));
    }
    pid = entry.parent;
  }
  return starts;
}

interface Session {
  role: string;
  name: string;
}

function sessionOf(start: StartValues | undefined): Session | string {
  if (start === undefined) {
    return "the start environment of a claude process above this command cannot be read.";
  }
  const role = start.get(ROLE_VARIABLE);
  if (!role) {
    return `a claude process above this command has no ${ROLE_VARIABLE}.`;
  }
  const name = start.get(NAME_VARIABLE);
  return name
    ? { role, name }
    : `a claude process above this command has no ${NAME_VARIABLE}.`;
}

function claimed(starts: (StartValues | undefined)[]): Session | string {
  const sessions = starts.map(sessionOf);
  const fault = sessions.find((session) => typeof session === "string");
  if (fault !== undefined) {
    return fault;
  }
  const [first, ...others] = sessions as [Session, ...Session[]];
  if (others.some((s) => s.role !== first.role || s.name !== first.name)) {
    return "the claude processes above this command differ in role or name.";
  }
  return JUDGE_ROLES.includes(first.role)
    ? first
    : `a claude process above this command has the wrong role, "${first.role}".`;
}

async function unrecorded(
  deps: Deps,
  main: string,
  { role, name }: Session,
): Promise<string | undefined> {
  const ledger = new Ledger(
    deps.fs,
    deps.clock,
    deps.ids,
    resolve(main, DEFAULT_LEDGER),
  );
  let recorded: string | undefined;
  try {
    const { events } = await ledger.list({ kind: "session.launch" });
    recorded = events.filter((event) => event.agent === name).at(-1)?.role;
  } catch (error) {
    return `the launch records cannot be read (${(error as Error).message}).`;
  }
  if (recorded === undefined) {
    return `there is no launch record for "${name}" in the ledger of the main checkout.`;
  }
  return recorded === role
    ? undefined
    : `the newest launch record of "${name}" has the role "${recorded}", not "${role}".`;
}

async function faultOf(
  deps: Deps,
  main: string,
  act: JudgeAct,
): Promise<string | undefined> {
  const starts =
    deps.processes === undefined
      ? undefined
      : await claudeStartsAbove(deps.processes);
  if (starts === undefined) {
    return "the processes above this command cannot be read.";
  }
  if (starts.length === 0) {
    return act === "send back"
      ? undefined
      : "no claude process is above this command, so no session can be checked.";
  }
  const session = claimed(starts);
  return typeof session === "string"
    ? session
    : await unrecorded(deps, main, session);
}

async function commonCheckout(
  fs: FileSystem,
  checkout: string,
): Promise<string | undefined> {
  const pointer = join(checkout, ".git");
  if (await fs.isDirectory(pointer)) {
    return checkout;
  }
  let link: string;
  try {
    link = await fs.readFile(pointer);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  const gitdir = resolve(checkout, /^gitdir: (.+)$/m.exec(link)?.[1] ?? ".");
  const common = await fs.readFile(join(gitdir, "commondir"));
  return dirname(resolve(gitdir, common.trim()));
}

async function checkoutHolding(
  fs: FileSystem,
  folder: string,
): Promise<string | undefined> {
  let at = resolve(folder);
  let main = await commonCheckout(fs, at);
  while (main === undefined && dirname(at) !== at) {
    at = dirname(at);
    main = await commonCheckout(fs, at);
  }
  return main;
}

async function mainCheckoutOf(deps: Deps): Promise<string | undefined> {
  if (deps.bundleUrl === undefined) {
    return undefined;
  }
  const checkout = resolve(dirname(fileURLToPath(deps.bundleUrl)), "../..");
  try {
    return (
      (await commonCheckout(deps.fs, checkout)) ??
      (await checkoutHolding(deps.fs, deps.cwd))
    );
  } catch (error) {
    throw new JudgeError(
      `The role of this session cannot be checked: the main checkout cannot be found from ${checkout} or ${deps.cwd} (${(error as Error).message}). Run the command and the harness bundle from a whole git checkout, then rerun.`,
    );
  }
}

export async function requireJudge(deps: Deps, act: JudgeAct): Promise<void> {
  const main = await mainCheckoutOf(deps);
  if (
    main === undefined ||
    !(await localFlagOn(deps.fs, main, JUDGE_ROLE_FLAG))
  ) {
    return;
  }
  const fault = await faultOf(deps, main, act);
  if (fault !== undefined) {
    throw new JudgeError(
      `Not allowed to ${act} this pull request: ${fault} Only a session with the role ${JUDGE_ROLES.join(" or ")} may. Start one with \`harness session spawn --role judge --pr <n>\` and run the command in that session.`,
    );
  }
}
