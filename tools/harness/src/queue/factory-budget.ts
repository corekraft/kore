const FACTORY_LABEL = "product-factory";

const URGENT_LABELS = ["bug", "tier:0"];

export interface Budgeted<T> {
  readonly kept: T[];
  readonly refused: number[];
}

export const isFactory = (labels: readonly string[]): boolean =>
  labels.includes(FACTORY_LABEL);

const isUrgent = (labels: readonly string[]): boolean =>
  URGENT_LABELS.every((label) => labels.includes(label));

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
