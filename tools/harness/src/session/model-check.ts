import type { Clock } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { displayName, modelOnScreen } from "./models.js";

/** The roles whose pane's model is verified on its screen before the brief is sent: the two that decide on a different model. */
export const MODEL_CHECKED_ROLES: readonly string[] = [
  "researcher",
  "challenger",
];

/** How long the pane may take to show its model: a fresh claude draws its banner within this. */
const OBSERVE_TIMEOUT_MS = 60_000;
/** The pause between two reads of the pane's screen. */
const OBSERVE_INTERVAL_MS = 2_000;
/** The screen lines each read asks for, enough for the banner and the status line. */
const READ_LINES = 40;

/** What the pane's screen showed about its model: verified, another model, or nothing that says which. */
export type ModelObservation =
  | { status: "verified" }
  | { status: "mismatch"; seen: string }
  | { status: "unobservable"; reason: string };

/**
 * Polls a pane's screen until it shows the requested model's name, another known model's name, or a timeout. A
 * model the harness has no name for, and a pane hc cannot read, are unobservable.
 */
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

/** The refusal for a pane whose model did not verify: both models named, that the brief was not sent, and the relaunch with --model. */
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

/** The refusal for a model with no display name, given before any pane starts: the pane's model could never be checked. */
export function unknownModelRefusal(name: string, model: string): string {
  return `${model} has no display name the harness knows, so ${name}'s model cannot be verified. Nothing was started. Pass a model the harness names, such as claude-haiku-5-5 or claude-sonnet-5-5.`;
}
