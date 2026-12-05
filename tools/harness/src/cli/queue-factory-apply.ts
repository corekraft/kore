import { factoryShare, type FactoryShare } from "../goal/index.js";

const URGENT_LABELS = ["bug", "tier:0"];

export interface Budgeted<T> {
  readonly kept: T[];
  readonly refused: number[];
}

const isFactory = (number: number, labels: readonly string[]): boolean =>
  factoryShare([{ number, labels }]).factory === 1;

const isUrgent = (labels: readonly string[]): boolean =>
  URGENT_LABELS.every((label) => labels.includes(label));

const isBudgeted = (number: number, labels: readonly string[]): boolean =>
  isFactory(number, labels) && !isUrgent(labels);

export function applyFactoryBudget<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  { share, limit }: FactoryShare,
): Budgeted<T> {
  const atLimit = share !== null && share >= limit;
  const refuses = ({ number }: T) =>
    atLimit && isBudgeted(number, labels.get(number) ?? []);
  return {
    kept: ready.filter((item) => !refuses(item)),
    refused: ready.filter(refuses).map(({ number }) => number),
  };
}

export function criticalFirst<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  critical: ReadonlySet<number>,
): T[] {
  const ownOf = (number: number) => labels.get(number) ?? [];
  const isCritical = ({ number }: T) =>
    critical.has(number) && !isFactory(number, ownOf(number));
  const last = ready.map(isCritical).lastIndexOf(true);
  if (last === -1) {
    return [...ready];
  }
  const moved = ready
    .slice(0, last)
    .filter(({ number }) => isBudgeted(number, ownOf(number)));
  const stay = ready.filter(
    (item, index) =>
      index >= last || !isBudgeted(item.number, ownOf(item.number)),
  );
  const pivot = stay.findIndex(({ number }) => number === ready[last]?.number);
  return [...stay.slice(0, pivot + 1), ...moved, ...stay.slice(pivot + 1)];
}
