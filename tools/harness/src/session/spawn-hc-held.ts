import { join } from "node:path";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { hcMessage } from "./backend.js";
import {
  MODEL_CHECKED_ROLES,
  modelRefusal,
  observeModel,
  unknownModelRefusal,
} from "./model-check.js";
import { displayName } from "./models.js";
import type { Admitted } from "./spawn-hc-admit.js";
import { briefOperand } from "./spawn-hc-brief.js";
import type { SessionRecord } from "./registry.js";

/** Whether a role's pane starts held: its model is verified on its screen before its brief is sent. */
export function isHeld(role: string): boolean {
  return MODEL_CHECKED_ROLES.includes(role);
}

/**
 * The exec wrapper's last arguments: --hold for a held role, whose brief the spawn sends once its model verifies, else
 * the brief operand itself.
 */
export async function launchArgs(
  fs: Pick<FileSystem, "writeFile">,
  main: string,
  values: { name: string; role: string },
  brief: string,
): Promise<string[]> {
  return isHeld(values.role)
    ? ["--hold"]
    : [await briefOperand(fs, main, values.name, brief)];
}

/** The refusal for a held role whose model has no display name, given before any pane starts; undefined when the model can be checked. */
export function unknownHeldModel(values: {
  name: string;
  role: string;
  model: string;
}): string | undefined {
  return isHeld(values.role) && displayName(values.model) === undefined
    ? unknownModelRefusal(values.name, values.model)
    : undefined;
}

/**
 * Stops a held pane that never got its brief, and closes its record as blocked with the refusal. When hc cannot stop the
 * pane, the record stays open and the refusal names the close to run.
 */
async function stopHeld(
  deps: Pick<CliDeps, "clock">,
  admitted: Admitted,
  settled: SessionRecord,
  terminal: string,
  refusal: string,
): Promise<string> {
  const stopped = await admitted.terminals.kill(terminal);
  if ("error" in stopped) {
    return `${refusal} hc could not stop the pane (${hcMessage(stopped)}); if your terminal spawned it, close it with hc kill ${terminal}, then hc rm ${terminal}, and the next spawn frees the name; otherwise pick another name.`;
  }
  const at = deps.clock.now().toISOString();
  await admitted.reserved.registry.write({
    ...settled,
    closedAt: at,
    result: { outcome: "blocked", at, summary: refusal },
  });
  return `${refusal} Its pane was stopped and its record closed as blocked.`;
}

/**
 * Verifies a held pane's model on its screen, then sends the pane its brief. A pane whose model drifted or cannot be
 * observed, or that hc will not take the brief in, is stopped and named, and the brief is never sent to a drifted pane.
 */
export async function verifyThenSend(
  deps: Pick<CliDeps, "clock" | "fs">,
  admitted: Admitted,
  settled: SessionRecord,
  terminal: string,
  brief: string,
): Promise<{ error: string } | { verified: true }> {
  const { name, role, model } = admitted.requested.values;
  const observed = await observeModel(
    deps,
    admitted.terminals,
    terminal,
    model,
  );
  if (observed.status !== "verified") {
    const refusal = modelRefusal(name, role, model, observed);
    return {
      error: await stopHeld(deps, admitted, settled, terminal, refusal),
    };
  }
  // A send is one line: hc submits each line of a multi-line send on its own, so the brief goes to its file and the pane is told where it is.
  const path = join(admitted.reserved.main, ".kore", "brief", `${name}.md`);
  await deps.fs.writeFile(path, brief);
  const pointer = `Your brief is in ${path}. Read that file in full and do the work it describes.`;
  const sent = await admitted.terminals.send(terminal, pointer);
  if ("error" in sent) {
    const refusal = `hc did not take ${name}'s brief: ${hcMessage(sent)}.`;
    return {
      error: await stopHeld(deps, admitted, settled, terminal, refusal),
    };
  }
  return { verified: true };
}
