import type { Carry } from "../judge/index.js";

const SHORT_LENGTH = 7;

const short = (head: string): string => head.slice(0, SHORT_LENGTH);

export function carryLines(carries: readonly Carry[]): string {
  return carries
    .map(
      (carry) =>
        `carry: head ${short(carry.from)} ${carry.outcome} to head ${short(carry.to)}\n`,
    )
    .join("");
}

export function carryJson(carries: readonly Carry[]): {
  readonly carries?: readonly Carry[];
} {
  return carries.length === 0 ? {} : { carries };
}
