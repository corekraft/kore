export const CELL_WORDS = [
  "blank",
  "off",
  "ready",
  "active",
  "not-proven",
] as const;

export type Cell = (typeof CELL_WORDS)[number];

export type ActivationReason = "test failed" | "test unclear";

export interface ActivationCell {
  feature: string;
  env: string;
  cell: Cell;
  since: string | null;
  reason: ActivationReason | null;
}

export interface ActivationSource {
  cells(service: string): ActivationCell[];
}
