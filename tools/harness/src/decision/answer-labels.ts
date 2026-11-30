// The two labels a decision answer sets on an open shape:decision issue (plan 18, #2258): a hold makes
// the decision a one-way wait, and a question pauses its default. Their own file, so answer-hold.ts and
// answer-hold-apply.ts share the names and how each label is created, without importing each other.
// Only `decision answer` sets these labels. Nothing reads them yet: the readers come with the inbox (#2262)
// and `decision default` (#2264). This file only names and describes them.

/** The label a hold sets: the decision is a one-way wait and never takes its default. */
export const ONE_WAY_WAIT_LABEL = "decision:one-way-wait";

/** The label a question sets: the decision's default waits until the owner's next reply that is not a question. */
export const PAUSED_DECISION_LABEL = "decision:paused";

/** A label this command sets or removes on a decision. */
export type DecisionLabel =
  typeof ONE_WAY_WAIT_LABEL | typeof PAUSED_DECISION_LABEL;

/** The description and colour each label is created with, when the repository does not have it yet. */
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
