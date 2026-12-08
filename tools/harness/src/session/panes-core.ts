import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import {
  STOP_RECORD_VERSION,
  type PaneRef,
  type PaneStore,
} from "./panes-record.js";
import { windowRefusal, type MaintenanceRead } from "./panes-window-check.js";

export { readMaintenance, type MaintenanceRead } from "./panes-window-check.js";
export { KERNEL_REBOOT_FLAG, kernelRebootOn } from "./panes-flag.js";

export type TerminalPorts = Pick<
  Terminals,
  "self" | "list" | "kill" | "remove" | "send" | "wait"
>;

export interface PaneFailure {
  pane: PaneRef;
  cause: string;
}

export const WINDOW_GRACE_MS = 300_000;

export const WINDOW_PAUSE_MS = 1_000;

export const WINDOW_NOTICE =
  "sender: the reboot window (harness panes stop --window). The host reboots in the scheduled window. Finish your work and report now with harness session report; this pane is stopped when the grace period of five minutes ends.";

export interface StopPorts {
  terminals: TerminalPorts;
  store: PaneStore;
  now: () => string;
  consent: boolean;
  window?: boolean;
  rebootWindow?: boolean;
  maintenance?: () => Promise<MaintenanceRead>;
  pause?: (ms: number) => Promise<void>;
}

export const WINDOW_FLAG_REFUSAL =
  "harness panes stop --window is off: the kernel-reboot-in-window flag is off in the vps overlay (infra/environments/vps/environment.yaml), so no agent pane was notified or stopped. Leave out --window until that flag is on.";

export type StopOutcome =
  | { refused: string }
  | {
      stopped: PaneRef[];
      kept: PaneRef[];
      failed?: PaneFailure;
      notified?: PaneRef[];
      finished?: PaneRef[];
    };

export {
  restartPanes,
  type RestartOutcome,
  type RestartPorts,
} from "./panes-restart-core.js";

const SESSION_LABEL = "kore-session";

function isNotFound(error: TerminalError): boolean {
  return error.error.kind === "not-found";
}

function paneOf(terminal: Terminal): PaneRef | undefined {
  const name = terminal.labels[SESSION_LABEL];
  if (terminal.state !== "live" || name === undefined) {
    return undefined;
  }
  return {
    terminal: terminal.id,
    name,
    cwd: terminal.cwd,
    labels: labelsOf(terminal.labels),
    ...(terminal.parent === undefined ? {} : { parent: terminal.parent }),
    launch: launchOf(terminal.argv),
  };
}

function consentMessage(panes: PaneRef[]): string {
  const names = panes.map((pane) => `${pane.name} (${pane.terminal})`);
  return `stop would stop ${names.join(", ")}; nothing was stopped. Rerun with --yes to stop them`;
}

async function saveRecord(
  store: PaneStore,
  now: () => string,
  panes: PaneRef[],
): Promise<void> {
  if (panes.length === 0) {
    await store.clear();
    return;
  }
  await store.write({ version: STOP_RECORD_VERSION, stoppedAt: now(), panes });
}

export async function stopPanes(ports: StopPorts): Promise<StopOutcome> {
  if (ports.window === true && ports.rebootWindow !== true) {
    return { refused: WINDOW_FLAG_REFUSAL };
  }
  if (ports.window === true) {
    const refused = windowRefusal(
      ports.maintenance === undefined ? undefined : await ports.maintenance(),
      ports.now(),
      WINDOW_GRACE_MS,
    );
    if (refused !== undefined) {
      return { refused };
    }
  }
  const read = await ports.store.read();
  if (read.state === "unreadable") {
    return { refused: read.error };
  }
  const carried = read.state === "read" ? read.record.panes : [];
  const listed = await ports.terminals.list();
  if ("error" in listed) {
    return {
      refused: `cannot list the agent panes: ${causeOf(listed)}. Check that hc runs and lists its terminals (hc ls --all), then rerun harness panes stop.`,
    };
  }
  const self = ports.terminals.self();
  const live = listed.flatMap((terminal) => {
    const pane = paneOf(terminal);
    return pane === undefined ? [] : [pane];
  });
  const kept = live.filter((pane) => pane.terminal === self);
  const others = live.filter((pane) => pane.terminal !== self);
  if (ports.window === true) {
    return stopInWindow(ports, carried, self, kept, others);
  }
  return stopOutside(ports, carried, self, kept, others);
}

async function stopOutside(
  ports: StopPorts,
  carried: PaneRef[],
  self: string | undefined,
  kept: PaneRef[],
  others: PaneRef[],
): Promise<StopOutcome> {
  if (ports.rebootWindow !== true) {
    if (others.length > 0 && !ports.consent) {
      return { refused: consentMessage(others) };
    }
    return { ...(await stopEach(ports, carried, others)), kept };
  }
  const own = others.filter(
    (pane) => self !== undefined && pane.parent === self,
  );
  const foreign = others.filter((pane) => !own.includes(pane));
  if (foreign.length > 0) {
    return { refused: foreignMessage(foreign) };
  }
  if (own.length > 0 && !ports.consent) {
    return { refused: consentMessage(own) };
  }
  return { ...(await stopEach(ports, carried, own)), kept };
}

function foreignMessage(panes: PaneRef[]): string {
  const names = panes.map((pane) => `${pane.name} (${pane.terminal})`);
  return `stop would stop ${names.join(", ")}, which this session did not create; nothing was stopped. Outside the scheduled window a session closes only the panes it created, so let each pane's creator close it. The scheduled window stops every live pane: run harness panes stop --window in the window`;
}

function isGone(error: TerminalError): boolean {
  return error.error.kind === "not-found" || error.error.kind === "not-live";
}

async function waitForGrace(
  ports: StopPorts,
  panes: PaneRef[],
): Promise<PaneFailure | undefined> {
  const deadline = Date.parse(ports.now()) + WINDOW_GRACE_MS;
  for (const pane of panes) {
    for (;;) {
      const remaining = deadline - Date.parse(ports.now());
      if (remaining <= 0) {
        break;
      }
      const waited = await ports.terminals.wait(
        { terminal: pane.terminal },
        remaining,
      );
      if ("error" in waited) {
        if (waited.error.kind === "timeout" || isGone(waited)) {
          break;
        }
        if (waited.error.kind !== "woke") {
          return {
            pane,
            cause: `cannot wait out the grace period: ${causeOf(waited)}; nothing was stopped`,
          };
        }
        continue;
      }
      if (
        waited.finished.some(
          (item) => item.id === pane.terminal && item.state === "finished",
        )
      ) {
        break;
      }
      if (ports.pause === undefined) {
        return {
          pane,
          cause:
            "its wait ended while the pane is still live, and no pause is set to wait again; nothing was stopped",
        };
      }
      await ports.pause(Math.min(WINDOW_PAUSE_MS, remaining));
    }
  }
  return undefined;
}

async function stopInWindow(
  ports: StopPorts,
  carried: PaneRef[],
  self: string | undefined,
  kept: PaneRef[],
  others: PaneRef[],
): Promise<StopOutcome> {
  const notified: PaneRef[] = [];
  for (const pane of others) {
    const sent = await ports.terminals.send(pane.terminal, WINDOW_NOTICE);
    if ("error" in sent && isGone(sent)) {
      continue;
    }
    if ("error" in sent) {
      return {
        stopped: [],
        kept,
        notified,
        finished: [],
        failed: {
          pane,
          cause: `cannot send the notice: ${causeOf(sent)}; nothing was stopped`,
        },
      };
    }
    notified.push(pane);
  }
  const waitFailure = await waitForGrace(ports, notified);
  if (waitFailure !== undefined) {
    return { stopped: [], kept, notified, finished: [], failed: waitFailure };
  }
  const listed = await ports.terminals.list();
  if ("error" in listed) {
    return {
      refused: `cannot list the agent panes after the grace period: ${causeOf(listed)}. The notice was sent and nothing was stopped; check that hc runs (hc ls --all), then rerun harness panes stop --window.`,
    };
  }
  const live = listed.flatMap((terminal) => {
    const pane = paneOf(terminal);
    return pane !== undefined && pane.terminal !== self ? [pane] : [];
  });
  const unnoticed = live.find(
    (pane) => !others.some((other) => other.terminal === pane.terminal),
  );
  if (unnoticed !== undefined) {
    return {
      stopped: [],
      kept,
      notified,
      finished: [],
      failed: {
        pane: unnoticed,
        cause:
          "it started after the notice, so it was not told to finish; nothing was stopped",
      },
    };
  }
  const stillLive = live.filter((pane) =>
    notified.some((item) => item.terminal === pane.terminal),
  );
  const finished = others.filter(
    (pane) => !stillLive.some((item) => item.terminal === pane.terminal),
  );
  return {
    ...(await stopEach(ports, carried, stillLive)),
    kept,
    notified,
    finished,
  };
}

async function stopEach(
  ports: StopPorts,
  carried: PaneRef[],
  panes: PaneRef[],
): Promise<{ stopped: PaneRef[]; failed?: PaneFailure }> {
  const stopped: PaneRef[] = [];
  let record = carried;
  for (const pane of panes) {
    const before = record;
    record = [...record.filter((other) => other.name !== pane.name), pane];
    await saveRecord(ports.store, ports.now, record);
    const killed = await ports.terminals.kill(pane.terminal);
    if ("error" in killed && !isNotFound(killed)) {
      await saveRecord(ports.store, ports.now, before);
      return { stopped, failed: { pane, cause: causeOf(killed) } };
    }
    stopped.push(pane);
    const removed = await ports.terminals.remove(pane.terminal);
    if ("error" in removed && !isNotFound(removed)) {
      return {
        stopped,
        failed: {
          pane,
          cause: `${causeOf(removed)}; the pane is killed and recorded, so remove its terminal with hc rm ${pane.terminal}, then rerun harness panes restart`,
        },
      };
    }
  }
  return { stopped };
}
