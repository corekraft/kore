export type ChainAction =
  | "install-login-open"
  | "apply-wrong-name"
  | "pause-open"
  | "prepare-close"
  | "close"
  | "open-apply-stacks"
  | "write-made-up-values"
  | "restart";

export interface ChainStep {
  number: number;
  name: string;
  action: ChainAction;
  expect: string;
  note?: string;
}

const prepared =
  "This step first applies openbao-vault, then makes the namespace and the service account of the credential provider, then applies the credential-provider stack. The ordinary login works after that. The other names are still missing, so close pauses.";

export const chainSteps: readonly ChainStep[] = [
  {
    number: 1,
    name: "install-and-login-then-open",
    action: "install-login-open",
    expect: "open",
  },
  {
    number: 2,
    name: "apply-with-wrong-cluster-name",
    action: "apply-wrong-name",
    expect: "refused",
  },
  {
    number: 3,
    name: "pause-then-open",
    action: "pause-open",
    expect: "paused",
  },
  {
    number: 4,
    name: "prepare-then-close",
    action: "prepare-close",
    expect: "paused",
    note: prepared,
  },
  {
    number: 5,
    name: "open-then-apply",
    action: "open-apply-stacks",
    expect: "applied",
  },
  {
    number: 6,
    name: "write-made-up-values",
    action: "write-made-up-values",
    expect: "written",
  },
  {
    number: 7,
    name: "restart-openbao",
    action: "restart",
    expect: "restarted",
  },
  {
    number: 8,
    name: "close-with-names-made",
    action: "close",
    expect: "removed",
  },
  {
    number: 9,
    name: "close-again",
    action: "close",
    expect: "not proved",
  },
];

export function stepKey(step: ChainStep): string {
  return `${step.number}-${step.name}`;
}

export function describeSteps(steps: readonly ChainStep[]): string[] {
  return steps.map((step) => {
    const line = `step ${step.number} ${step.name}: ${step.action}, expected result ${step.expect}`;
    return step.note === undefined ? line : `${line}. ${step.note}`;
  });
}
