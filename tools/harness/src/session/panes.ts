import { mainRoot, type CliDeps, type Command } from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import {
  kernelRebootOn,
  readMaintenance,
  restartPanes,
  stopPanes,
  type MaintenanceRead,
  type PaneFailure,
  type RestartPorts,
  type StopPorts,
} from "./panes-core.js";
import { manualReason, manualStep, relaunchOn } from "./panes-launch.js";
import {
  briefPathOf,
  fileStopStore,
  stopRecordPath,
  type PaneRef,
  type PaneStore,
} from "./panes-record.js";
import { restartHelp, stopHelp } from "./panes-help.js";
import { FAILED } from "./output.js";
import { SessionRegistry } from "./registry.js";

export interface PaneOutput {
  stdout(text: string): void;
  stderr(text: string): void;
}

const named = (pane: PaneRef) => ({ terminal: pane.terminal, name: pane.name });

export function consentOf(options: Record<string, string | boolean>): boolean {
  return options["yes"] === true;
}

function held(panes: PaneRef[]): { pane: PaneRef; cause: string }[] {
  return panes.flatMap((pane) => {
    const cause = manualReason(pane);
    return cause === undefined ? [] : [{ pane, cause }];
  });
}

function refusal(output: PaneOutput, json: boolean, message: string): number {
  output.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return FAILED;
}

function failedStop(failure: PaneFailure) {
  return { ...named(failure.pane), cause: failure.cause };
}

function stopFailureLine(
  failed: PaneFailure,
  stoppedCount: number,
  windowed: boolean,
): string {
  const cannotStop = `cannot stop ${failed.pane.name} (${failed.pane.terminal}): ${failed.cause}.`;
  return windowed && stoppedCount === 0
    ? `${cannotStop} Nothing was stopped: fix the cause, then rerun harness panes stop --window.\n`
    : `${cannotStop} ${stoppedCount} pane(s) before it are stopped and recorded; fix the cause, then run harness panes restart to start them again.\n`;
}

export async function runStop(
  output: PaneOutput,
  json: boolean,
  ports: StopPorts,
): Promise<number> {
  const outcome = await stopPanes(ports);
  if ("refused" in outcome) {
    return refusal(output, json, outcome.refused);
  }
  const { stopped, kept, failed, notified = [], finished = [] } = outcome;
  const manual = held(stopped);
  if (json) {
    const body = {
      stopped: stopped.map(named),
      kept: kept.map(named),
      notRelaunchable: manual.map(({ pane, cause }) => ({
        ...named(pane),
        cause,
      })),
      ...(outcome.notified === undefined
        ? {}
        : { notified: notified.map(named), finished: finished.map(named) }),
      ...(failed === undefined ? {} : { failed: failedStop(failed) }),
    };
    output.stdout(`${JSON.stringify(body)}\n`);
  } else {
    for (const pane of notified) {
      output.stdout(`notified ${pane.name} (${pane.terminal})\n`);
    }
    for (const pane of stopped) {
      output.stdout(`stopped ${pane.name} (${pane.terminal})\n`);
    }
    for (const pane of finished) {
      output.stdout(
        `finished during the grace period: ${pane.name} (${pane.terminal}), so it was not stopped\n`,
      );
    }
    for (const pane of kept) {
      output.stdout(
        `kept ${pane.name} (${pane.terminal}): it is the terminal this command runs from, so it is not stopped\n`,
      );
    }
    for (const { pane, cause } of manual) {
      output.stdout(
        `not relaunchable: ${pane.name} (${pane.terminal}): ${cause}. ${manualStep(pane)}\n`,
      );
    }
    if (stopped.length === 0 && kept.length === 0 && failed === undefined) {
      output.stdout("no agent pane was live, so none was stopped\n");
    }
  }
  if (failed === undefined) {
    return 0;
  }
  output.stderr(
    stopFailureLine(failed, stopped.length, outcome.notified !== undefined),
  );
  return FAILED;
}

function printRestart(
  output: PaneOutput,
  json: boolean,
  outcome: {
    started: PaneRef[];
    manual: PaneRef[];
    unparented: PaneFailure[];
    remaining: PaneRef[];
    failed?: PaneFailure;
  },
): void {
  const { started, remaining, failed, unparented } = outcome;
  const manual = held(outcome.manual);
  if (json) {
    const body = {
      started: started.map((pane) => pane.name),
      notRelaunchable: manual.map(({ pane, cause }) => ({
        name: pane.name,
        cause,
      })),
      unparented: unparented.map(({ pane, cause }) => ({
        name: pane.name,
        cause,
      })),
      remaining: remaining.map((pane) => pane.name),
      ...(failed === undefined
        ? {}
        : { failed: { name: failed.pane.name, cause: failed.cause } }),
    };
    output.stdout(`${JSON.stringify(body)}\n`);
    return;
  }
  for (const pane of started) {
    const note = unparented.find((item) => item.pane.name === pane.name);
    output.stdout(
      note === undefined
        ? `started ${pane.name}\n`
        : `started ${pane.name}, without its parent: ${note.cause}\n`,
    );
  }
  for (const { pane, cause } of manual) {
    output.stderr(
      `not relaunched: ${pane.name}: ${cause}. ${manualStep(pane)}\n`,
    );
  }
  if (started.length === 0 && remaining.length === 0 && failed === undefined) {
    output.stdout("the stop record lists no agent pane, so none was started\n");
  }
}

export async function runRestart(
  output: PaneOutput,
  json: boolean,
  ports: RestartPorts,
): Promise<number> {
  const outcome = await restartPanes(ports);
  if ("refused" in outcome) {
    return refusal(output, json, outcome.refused);
  }
  printRestart(output, json, outcome);
  const { remaining, failed } = outcome;
  if (failed !== undefined) {
    output.stderr(
      `cannot start ${failed.pane.name}: ${failed.cause}. ${remaining.length} pane(s) stay in the stop record; fix the cause, then run harness panes restart again.\n`,
    );
  }
  return failed === undefined && remaining.length === 0 ? 0 : FAILED;
}

async function storeFor(deps: CliDeps): Promise<PaneStore | string> {
  const main = await mainRoot(deps);
  return main === undefined
    ? "cannot find the main checkout to keep the stop record in: run from a kore checkout, or set KORE_ROOT to one"
    : fileStopStore(deps.fs, stopRecordPath(main));
}

async function writeBriefFile(
  deps: CliDeps,
  name: string,
  brief: string,
): Promise<string> {
  const main = await mainRoot(deps);
  if (main === undefined) {
    throw new Error(
      "cannot find the main checkout to keep the brief in: run from a kore checkout, or set KORE_ROOT to one",
    );
  }
  const path = briefPathOf(main, name);
  await deps.fs.writeFile(path, brief);
  return path;
}

async function maintenanceFor(deps: CliDeps): Promise<MaintenanceRead> {
  const main = await mainRoot(deps);
  return main === undefined
    ? {
        unreadable:
          "cannot find the main checkout that holds the window inventory",
      }
    : readMaintenance((path) => deps.fs.readFile(path), main);
}

async function rebootWindowFor(deps: CliDeps): Promise<boolean> {
  const main = await mainRoot(deps);
  return main !== undefined && (await kernelRebootOn(deps.fs, main));
}

const stop: Command = {
  summary:
    "stop agent panes before a host reboot, recording each so restart can start it again. With --yes and the kernel-reboot-in-window flag off (the default), it stops every live agent pane except its own terminal, as on main. With the flag on, --yes stops only the panes this session created and refuses while another session's pane is live, and --window stops every live agent pane in the scheduled reboot window; with the flag off, --window refuses.",
  options: { yes: "boolean", window: "boolean" },
  help: stopHelp,
  run: async (context) => {
    const store = await storeFor(context.deps);
    if (typeof store === "string") {
      return refusal(context.deps, context.json, store);
    }
    return runStop(context.deps, context.json, {
      terminals: terminalsFor(context.deps),
      store,
      now: () => context.deps.clock.now().toISOString(),
      consent: consentOf(context.options),
      window: context.options["window"] === true,
      rebootWindow: await rebootWindowFor(context.deps),
      maintenance: () => maintenanceFor(context.deps),
      pause: (ms) => context.deps.clock.sleep(ms),
      writeBrief: (name, brief) => writeBriefFile(context.deps, name, brief),
    });
  },
};

const restart: Command = {
  summary:
    "start again the agent panes that the stop record lists, after a host reboot",
  help: restartHelp,
  run: async (context) => {
    const store = await storeFor(context.deps);
    if (typeof store === "string") {
      return refusal(context.deps, context.json, store);
    }
    const registry = await SessionRegistry.open(context.deps);
    return runRestart(context.deps, context.json, {
      store,
      relaunch: relaunchOn(
        terminalsFor(context.deps),
        await rebootWindowFor(context.deps),
      ),
      rebind: (name, terminal) => registry.rebind(name, terminal),
    });
  },
};

export const panes = { stop, restart };
