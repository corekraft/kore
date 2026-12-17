const FACTORY_LABEL = "product-factory";

const BUG_LABEL = "bug";
const URGENT_TIER_PREFIX = "tier:now-";

export interface Budgeted<T> {
  readonly kept: T[];
  readonly refused: number[];
}

export const isFactory = (labels: readonly string[]): boolean =>
  labels.includes(FACTORY_LABEL);

const isUrgent = (labels: readonly string[]): boolean =>
  labels.includes(BUG_LABEL) &&
  labels.some((label) => label.startsWith(URGENT_TIER_PREFIX));

export const isBudgeted = (labels: readonly string[]): boolean =>
  isFactory(labels) && !isUrgent(labels);

export function applyFactoryBudget<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  { share, limit }: { readonly share: number | null; readonly limit: number },
): Budgeted<T> {
  const atLimit = share !== null && share >= limit;
  const refuses = ({ number }: T) =>
    atLimit && isBudgeted(labels.get(number) ?? []);
  return {
    kept: ready.filter((item) => !refuses(item)),
    refused: ready.filter(refuses).map(({ number }) => number),
  };
}
