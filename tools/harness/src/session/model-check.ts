import type { Clock } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { displayName, modelOnScreen } from "./models.js";

export const MODEL_CHECKED_ROLES: readonly string[] = [
  "researcher",
  "challenger",
];

const OBSERVE_TIMEOUT_MS = 60_000;
const OBSERVE_INTERVAL_MS = 2_000;
const READ_LINES = 40;

export type ModelObservation =
  | { status: "verified" }
  | { status: "mismatch"; seen: string }
  | { status: "unobservable"; reason: string };

export async function observeModel(
  deps: { clock: Pick<Clock, "now" | "sleep"> },
  terminals: Pick<Terminals, "read">,
  terminal: string,
  model: string,
): Promise<ModelObservation> {
  if (displayName(model) === undefined) {
    return {
      status: "unobservable",
      reason: `${model} has no display name the harness knows`,
    };
  }
  const deadline = deps.clock.now().getTime() + OBSERVE_TIMEOUT_MS;
  for (;;) {
    const read = await terminals.read(terminal, READ_LINES);
    if ("error" in read) {
      return {
        status: "unobservable",
        reason: read.error.message,
      };
    }
    const screen = modelOnScreen(model, read.text);
    if (screen.status === "verified") {
      return { status: "verified" };
    }
    if (screen.status === "mismatch") {
      return { status: "mismatch", seen: screen.seen };
    }
    if (deps.clock.now().getTime() >= deadline) {
      return {
        status: "unobservable",
        reason: `its screen showed no model name within ${OBSERVE_TIMEOUT_MS / 1000} s`,
      };
    }
    await deps.clock.sleep(OBSERVE_INTERVAL_MS);
  }
}

export function modelRefusal(
  name: string,
  role: string,
  model: string,
  observation: Exclude<ModelObservation, { status: "verified" }>,
): string {
  const requested = `${displayName(model) ?? model} (${model})`;
  const what =
    observation.status === "mismatch"
      ? `${name} runs ${observation.seen}, but ${requested} was requested.`
      : `${name}'s model could not be verified: ${observation.reason}.`;
  return `${what} Its brief was not sent. Relaunch it with --model ${model}: rerun session spawn --role ${role} --name ${name} --model ${model} with the same brief.`;
}

export function unknownModelRefusal(name: string, model: string): string {
  return `${model} has no display name the harness knows, so ${name}'s model cannot be verified. Nothing was started. Pass a model the harness names, such as claude-haiku-5-5 or claude-sonnet-5-5.`;
}
