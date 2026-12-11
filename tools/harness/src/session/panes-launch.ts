import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import type { Launch, PaneRef } from "./panes-record.js";

export type Relaunched =
  | { ok: true; terminal: string; unparented?: string }
  | { ok: false; cause: string };

export const RECORD_LOCATION =
  ".kore/state/agent-panes/stop.json in the main checkout";

const HC_LABEL_PREFIX = "herdr.";
const SESSION_LABEL = "kore-session";
const HELD = "--hold";
const SESSION_FLAGS = ["--role", "--model", "--effort", "--name"];
const HARNESS_BUNDLE = /(^|[\\/])harness\.mjs$/;
const BRIEF_POINTER =
  /^Your brief is longer than one command line can carry, so it is in (.+)\. Read that file in full and do the work it describes\.$/;
const NOT_KNOWN_SHAPE =
  "its launch is not the known session exec shape, so its argv is not recorded";
const HELD_LAUNCH =
  "its launch is a held launch: its brief is sent after a model check, which a restart does not repeat";

function sessionNameOf(argv: readonly string[]): string | undefined {
  const [node, bundle, session, exec, ...rest] = argv;
  if (
    node !== "node" ||
    bundle === undefined ||
    !HARNESS_BUNDLE.test(bundle) ||
    session !== "session" ||
    exec !== "exec"
  ) {
    return undefined;
  }
  const values: Record<string, string> = {};
  for (const [index, flag] of SESSION_FLAGS.entries()) {
    const value = rest[index * 2 + 1];
    if (
      rest[index * 2] !== flag ||
      value === undefined ||
      value.startsWith("--")
    ) {
      return undefined;
    }
    values[flag] = value;
  }
  const operand = rest.slice(SESSION_FLAGS.length * 2);
  const path = BRIEF_POINTER.exec(operand[0] ?? "")?.[1];
  const name = values["--name"];
  return operand.length === 1 &&
    path !== undefined &&
    name !== undefined &&
    path.endsWith(`/.kore/brief/${name}.md`)
    ? name
    : undefined;
}

export function launchOf(argv: readonly string[] | undefined): Launch {
  if (argv === undefined || argv.length === 0) {
    return { manual: "hc reported no launch argv for this terminal" };
  }
  if (argv.includes(HELD)) {
    return { manual: HELD_LAUNCH };
  }
  return sessionNameOf(argv) === undefined
    ? { manual: NOT_KNOWN_SHAPE }
    : { argv: [...argv] };
}

export function labelsOf(
  labels: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(labels).filter(([key]) => !key.startsWith(HC_LABEL_PREFIX)),
  );
}

export function manualReason(pane: PaneRef): string | undefined {
  return "manual" in pane.launch ? pane.launch.manual : undefined;
}

export function manualStep(pane: PaneRef): string {
  return `start ${pane.name} again with harness session spawn (a held pane's brief is in .kore/brief/${pane.name}.md), then remove its entry from ${RECORD_LOCATION}`;
}

export function causeOf(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}

type Parent = { parent?: string; unparented?: string };

async function parentFor(
  terminals: Pick<Terminals, "get">,
  parent: string | undefined,
): Promise<Parent> {
  if (parent === undefined) {
    return {};
  }
  const found = await terminals.get(parent);
  return !("error" in found) && found.state === "live"
    ? { parent }
    : {
        unparented: `its parent ${parent} is not live, and hc starts a child only under a live parent`,
      };
}

function holdsPane(terminal: Terminal, pane: PaneRef): boolean {
  return (
    terminal.state === "live" &&
    terminal.labels[SESSION_LABEL] === pane.name &&
    terminal.cwd === pane.cwd
  );
}

async function holderOf(
  terminals: Pick<Terminals, "list">,
  pane: PaneRef,
): Promise<Relaunched> {
  const listed = await terminals.list({
    labels: { [SESSION_LABEL]: pane.name },
  });
  if ("error" in listed) {
    return { ok: false, cause: causeOf(listed) };
  }
  const holder = listed.find((terminal) => holdsPane(terminal, pane));
  return holder === undefined
    ? {
        ok: false,
        cause: `the name ${pane.name} is held by a terminal whose kore-session label and folder are not this pane's (${pane.cwd}); find it with hc ls --all, remove it with hc kill and hc rm, then rerun harness panes restart`,
      }
    : { ok: true, terminal: holder.id };
}

async function liveOf(
  terminals: Pick<Terminals, "list">,
  pane: PaneRef,
): Promise<{ live: string } | { error: string } | undefined> {
  const listed = await terminals.list({
    labels: { [SESSION_LABEL]: pane.name },
  });
  if ("error" in listed) {
    return { error: causeOf(listed) };
  }
  const holder = listed.find((terminal) => holdsPane(terminal, pane));
  return holder === undefined ? undefined : { live: holder.id };
}

export function relaunchOn(
  terminals: Pick<Terminals, "run" | "get" | "list">,
  reuseLive = false,
): (pane: PaneRef, parent: string | undefined) => Promise<Relaunched> {
  return async (pane, parent) => {
    if (!("argv" in pane.launch)) {
      return { ok: false, cause: pane.launch.manual };
    }
    const live = reuseLive ? await liveOf(terminals, pane) : undefined;
    if (live !== undefined && "error" in live) {
      return { ok: false, cause: live.error };
    }
    if (live !== undefined && "live" in live) {
      return { ok: true, terminal: live.live };
    }
    const restored = await parentFor(terminals, parent);
    const started = await terminals.run({
      argv: pane.launch.argv,
      name: pane.name,
      cwd: pane.cwd,
      labels: pane.labels,
      ...(restored.parent === undefined ? {} : { parent: restored.parent }),
    });
    if ("error" in started) {
      return started.error.kind === "name-taken"
        ? holderOf(terminals, pane)
        : { ok: false, cause: causeOf(started) };
    }
    return {
      ok: true,
      terminal: started.id,
      ...(restored.unparented === undefined
        ? {}
        : { unparented: restored.unparented }),
    };
  };
}
