import type { CapabilityStatus } from "../kb/index.js";

const LIVE_ENVIRONMENT = "kore-vps";

export const RUNGS: readonly CapabilityStatus[] = [
  "decided",
  "contract",
  "built",
  "proven",
  "live",
];

export interface LadderItem {
  role: "decision" | "contract" | "implementation";
  number: number;
  doneAt: Date | undefined;
}

export interface EnvironmentRecord {
  environment: string;
  at: Date;
}

export interface CapabilityFacts {
  items: LadderItem[];
  acceptedAdrs: Date[];
  proofs: EnvironmentRecord[];
  activations: EnvironmentRecord[];
}

function allDone(
  items: readonly LadderItem[],
  role: LadderItem["role"],
  at: number,
): boolean {
  const listed = items.filter((item) => item.role === role);
  return (
    listed.length > 0 &&
    listed.every(
      (item) => item.doneAt !== undefined && item.doneAt.getTime() <= at,
    )
  );
}

const onKoreVpsBy =
  (at: number) =>
  (record: EnvironmentRecord): boolean =>
    record.environment === LIVE_ENVIRONMENT && record.at.getTime() <= at;

export function firstLiveAt(facts: CapabilityFacts): Date | undefined {
  let first: Date | undefined;
  for (const record of facts.activations) {
    if (
      record.environment === LIVE_ENVIRONMENT &&
      (first === undefined || record.at.getTime() < first.getTime())
    ) {
      first = record.at;
    }
  }
  return first;
}

export function capabilityRung(
  facts: CapabilityFacts,
  asOf: Date,
): CapabilityStatus | undefined {
  const at = asOf.getTime();
  const reached: Record<CapabilityStatus, boolean> = {
    decided:
      allDone(facts.items, "decision", at) ||
      facts.acceptedAdrs.some((date) => date.getTime() <= at),
    contract: allDone(facts.items, "contract", at),
    built: allDone(facts.items, "implementation", at),
    proven: facts.proofs.some(onKoreVpsBy(at)),
    live: facts.activations.some(onKoreVpsBy(at)),
  };
  return RUNGS.filter((rung) => reached[rung]).at(-1);
}
