import { PAUSED_LABEL } from "../queue/index.js";

export { PAUSED_LABEL };

export const ONE_WAY_WAIT_LABEL = "decision:one-way-wait";

export const PAUSED_DECISION_LABEL = "decision:paused";

export type DecisionLabel =
  typeof ONE_WAY_WAIT_LABEL | typeof PAUSED_DECISION_LABEL;

export const LABEL_SPECS: Record<
  DecisionLabel,
  { readonly description: string; readonly color: string }
> = {
  [ONE_WAY_WAIT_LABEL]: {
    description:
      "One-way decision on hold: it waits for the owner's reply and never takes its default",
    color: "b60205",
  },
  [PAUSED_DECISION_LABEL]: {
    description:
      "Decision paused by an owner question: its default waits for the owner's next non-question reply",
    color: "fbca04",
  },
};
