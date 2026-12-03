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

export function isHeld(role: string): boolean {
  return MODEL_CHECKED_ROLES.includes(role);
}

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

export function unknownHeldModel(values: {
  name: string;
  role: string;
  model: string;
}): string | undefined {
  return isHeld(values.role) && displayName(values.model) === undefined
    ? unknownModelRefusal(values.name, values.model)
    : undefined;
}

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
