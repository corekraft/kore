import type { Raw } from "./run-measure-support.js";

export const SAMPLE_SEED = "queue-by-job";

export interface SampleInput {
  size: number;
  seed: string;
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

export const workflowOf = (run: Raw): string =>
  text(run["path"]).split("/").at(-1) ?? "";

function hash(value: string): number {
  let state = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    state ^= value.charCodeAt(index);
    state = Math.imul(state, 0x01000193) >>> 0;
  }
  return state;
}

function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function allocate(sizes: number[], total: number): number[] {
  const quotas = sizes.map(() => 0);
  for (let picked = 0; picked < total; picked++) {
    let best = -1;
    let bestScore = 0;
    sizes.forEach((size, index) => {
      const quota = quotas[index] ?? 0;
      const score = quota === 0 ? Infinity : size / (quota + 1);
      if (quota < size && score > bestScore) {
        best = index;
        bestScore = score;
      }
    });
    if (best < 0) {
      break;
    }
    quotas[best] = (quotas[best] ?? 0) + 1;
  }
  return quotas;
}

function drawn(pool: Raw[], count: number, seed: number): Raw[] {
  const next = generator(seed);
  const order = [...pool];
  for (let index = 0; index < count; index++) {
    const pick = index + Math.floor(next() * (order.length - index));
    const held = order[index] as Raw;
    order[index] = order[pick] as Raw;
    order[pick] = held;
  }
  return order.slice(0, count);
}

export function sampleRuns(runs: Raw[], input: SampleInput): Raw[] {
  const frame = runs.filter((run) => Number(run["run_attempt"] ?? 1) === 1);
  const strata = new Map<string, Raw[]>();
  for (const run of frame) {
    const name = workflowOf(run);
    strata.set(name, [...(strata.get(name) ?? []), run]);
  }
  const names = [...strata.keys()].sort();
  const quotas = allocate(
    names.map((name) => strata.get(name)?.length ?? 0),
    Math.min(input.size, frame.length),
  );
  return names.flatMap((name, index) =>
    drawn(
      strata.get(name) ?? [],
      quotas[index] ?? 0,
      hash(`${input.seed}:${name}`),
    ).sort((a, b) => Number(a["id"]) - Number(b["id"])),
  );
}
