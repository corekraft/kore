export type ChainAction =
  | "install-login-open"
  | "apply-wrong-name"
  | "pause-open"
  | "close"
  | "open-apply"
  | "restart";

export interface ChainStep {
  number: number;
  name: string;
  action: ChainAction;
  expect: string;
  note?: string;
}

const noRoleOnLocal =
  "Nothing makes the role kore-credential-provider on kore-local in this chain, so the ordinary login fails, and close answers not proved.";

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
    name: "close-before-the-stack",
    action: "close",
    expect: "not proved",
    note: noRoleOnLocal,
  },
  {
    number: 5,
    name: "open-then-apply",
    action: "open-apply",
    expect: "applied",
  },
  {
    number: 6,
    name: "restart-openbao",
    action: "restart",
    expect: "restarted",
  },
  {
    number: 7,
    name: "close-with-names-missing",
    action: "close",
    expect: "not proved",
    note: noRoleOnLocal,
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
