import { factoryShare, type FactoryShare } from "../goal/index.js";

const URGENT_LABELS = ["bug", "tier:0"];

export interface Budgeted<T> {
  readonly kept: T[];
  readonly refused: number[];
}

export function applyFactoryBudget<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  { share, limit }: FactoryShare,
): Budgeted<T> {
  const atLimit = share !== null && share >= limit;
  const refuses = ({ number }: T) => {
    const own = labels.get(number) ?? [];
    return (
      atLimit &&
      factoryShare([{ number, labels: own }]).factory === 1 &&
      !URGENT_LABELS.every((label) => own.includes(label))
    );
  };
  return {
    kept: ready.filter((item) => !refuses(item)),
    refused: ready.filter(refuses).map(({ number }) => number),
  };
}
