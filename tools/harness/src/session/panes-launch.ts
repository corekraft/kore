import type { Terminals, TerminalError } from "../terminal/index.js";
import type { Launch, PaneRef } from "./panes-record.js";

export type Relaunched = { ok: true } | { ok: false; cause: string };

export const RECORD_LOCATION =
  ".kore/state/agent-panes/stop.json in the main checkout";

const SECRET_NAME =
  /token|secret|passw|credential|api[-_]?key|private[-_]?key/i;
const TOKEN_SHAPE =
  /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AGE-SECRET-KEY-1[A-Z0-9]{20,}|hvs\.[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|authorization:|[a-z][\w+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i;
const HIDDEN_ASSIGNMENT =
  /(^|[^A-Za-z0-9_])[A-Za-z_]*(TOKEN|SECRET|PASSW|CREDENTIAL|API_?KEY)[A-Za-z_]*=\S/i;
const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=/;
const LONG_FLAG = /^--([A-Za-z][\w-]*)(=(.*))?$/;
const HC_LABEL_PREFIX = "herdr.";
const HELD = "--hold";

function secretIn(argv: readonly string[]): string | undefined {
  if (argv.includes(HELD)) {
    return "is a held launch: its brief is sent after a model check, which a restart does not repeat";
  }
  for (const [index, item] of argv.entries()) {
    const assignment = ASSIGNMENT.exec(item);
    if (assignment !== null && SECRET_NAME.test(assignment[1] ?? "")) {
      return `sets ${assignment[1]}, a secret-named variable`;
    }
    const flag = LONG_FLAG.exec(item);
    if (flag !== null && SECRET_NAME.test(flag[1] ?? "")) {
      const value = flag[3] ?? argv[index + 1];
      if (value !== undefined && value !== "") {
        return `passes --${flag[1]}, a secret-named flag`;
      }
    }
    if (TOKEN_SHAPE.test(item)) {
      return "holds a token-shaped value";
    }
    if (HIDDEN_ASSIGNMENT.test(item)) {
      return "holds a secret-named variable inside an argument";
    }
  }
  return undefined;
}

export function launchOf(argv: readonly string[] | undefined): Launch {
  if (argv === undefined || argv.length === 0) {
    return { manual: "hc reported no launch argv for this terminal" };
  }
  const secret = secretIn(argv);
  return secret === undefined
    ? { argv: [...argv] }
    : { manual: `its launch ${secret}` };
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

export function relaunchOn(
  terminals: Pick<Terminals, "run">,
): (pane: PaneRef) => Promise<Relaunched> {
  return async (pane) => {
    if (!("argv" in pane.launch)) {
      return { ok: false, cause: pane.launch.manual };
    }
    const started = await terminals.run({
      argv: pane.launch.argv,
      name: pane.name,
      cwd: pane.cwd,
      labels: pane.labels,
    });
    if (!("error" in started)) {
      return { ok: true };
    }
    if (started.error.kind === "name-taken") {
      return { ok: true };
    }
    return { ok: false, cause: causeOf(started) };
  };
}
