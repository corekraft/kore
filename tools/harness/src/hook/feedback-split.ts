import { tmpdir } from "node:os";
import { join } from "node:path";
import { promptStepOf, type PromptStep } from "../flow/index.js";
import { isName, type SplitOrigin } from "../ledger/index.js";
import type { FileSystem } from "../runtime/index.js";

export { compactionCapOf } from "./compaction-cap.js";

export const splitStateFile = (session: unknown): string =>
  join(
    tmpdir(),
    `kore-split-${(typeof session === "string" ? session : "default").replace(/[^\w.-]/g, "_")}.json`,
  );

export interface Usage {
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

export interface Request {
  id?: string;
  model: string;
  prompt: number;
  usage: Usage;
}

export interface StepTotals {
  requests: number;
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

export interface ModelSplit {
  model: string;
  firstPrompt: number;
  priorLargest: number;
  priorOver: number;
  low: StepTotals;
  high: StepTotals;
}

export interface SplitState {
  offset: number;
  models: ModelSplit[];
  last?: Request;
  lastOver?: boolean;
}

export const EMPTY_SPLIT: SplitState = { offset: 0, models: [] };

const zero = (): StepTotals => ({
  requests: 0,
  input: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
  output: 0,
});

const count = (v: unknown): number =>
  Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0;

function requestOf(raw: string): Request | undefined {
  try {
    const value = JSON.parse(raw) as {
      type?: unknown;
      message?: { id?: unknown; model?: unknown; usage?: unknown };
    };
    const message = value.message;
    const usage = message?.usage as Record<string, unknown> | undefined;
    if (
      value.type !== "assistant" ||
      usage === undefined ||
      typeof message?.model !== "string" ||
      !isName(message.model)
    ) {
      return undefined;
    }
    const breakdown: unknown = usage["cache_creation"];
    const hasBreakdown = typeof breakdown === "object" && breakdown !== null;
    const parts = hasBreakdown ? (breakdown as Record<string, unknown>) : {};
    const tokens: Usage = {
      input: count(usage["input_tokens"]),
      cacheWrite5m: hasBreakdown
        ? count(parts["ephemeral_5m_input_tokens"])
        : 0,
      cacheWrite1h: hasBreakdown
        ? count(parts["ephemeral_1h_input_tokens"])
        : count(usage["cache_creation_input_tokens"]),
      cacheRead: count(usage["cache_read_input_tokens"]),
      output: count(usage["output_tokens"]),
    };
    const id = typeof message.id === "string" ? message.id : undefined;
    return {
      ...(id === undefined ? {} : { id }),
      model: message.model,
      prompt:
        tokens.input +
        tokens.cacheWrite5m +
        tokens.cacheWrite1h +
        tokens.cacheRead,
      usage: tokens,
    };
  } catch {
    return undefined;
  }
}

const addTo = (t: StepTotals, u: Usage, sign: 1 | -1): StepTotals => ({
  requests: t.requests + sign,
  input: t.input + sign * u.input,
  cacheWrite5m: t.cacheWrite5m + sign * u.cacheWrite5m,
  cacheWrite1h: t.cacheWrite1h + sign * u.cacheWrite1h,
  cacheRead: t.cacheRead + sign * u.cacheRead,
  output: t.output + sign * u.output,
});

function applied(models: ModelSplit[], r: Request, sign: 1 | -1): ModelSplit[] {
  const found = models.find((m) => m.model === r.model);
  const base: ModelSplit = found ?? {
    model: r.model,
    firstPrompt: r.prompt,
    priorLargest: 0,
    priorOver: 0,
    low: zero(),
    high: zero(),
  };
  const step: PromptStep = promptStepOf(r.prompt);
  const next: ModelSplit =
    step === "low"
      ? { ...base, low: addTo(base.low, r.usage, sign) }
      : { ...base, high: addTo(base.high, r.usage, sign) };
  return found === undefined
    ? [...models, next]
    : models.map((m) => (m === found ? next : m));
}

function folded(models: ModelSplit[], r: Request, over: boolean): ModelSplit[] {
  return models.map((m) =>
    m.model === r.model
      ? {
          ...m,
          priorLargest: Math.max(m.priorLargest, r.prompt),
          priorOver: m.priorOver + (over ? 1 : 0),
        }
      : m,
  );
}

export function advanceSplit(
  state: SplitState,
  text: string,
  cap?: number,
): SplitState {
  const end = text.lastIndexOf("\n") + 1;
  let models = state.models;
  let last = state.last;
  let lastOver = state.lastOver === true;
  for (const raw of text.slice(0, end).split("\n")) {
    const r = requestOf(raw);
    if (r === undefined) {
      continue;
    }
    if (
      last !== undefined &&
      r.id !== undefined &&
      r.id === last.id &&
      r.model === last.model
    ) {
      models = applied(models, last, -1);
    } else if (last !== undefined) {
      models = folded(models, last, lastOver);
    }
    models = applied(models, r, 1);
    last = r;
    lastOver = cap !== undefined && r.prompt > cap;
  }
  return {
    offset: state.offset + Buffer.byteLength(text.slice(0, end)),
    models,
    ...(last === undefined ? {} : { last, lastOver }),
  };
}

function figuresOf(
  m: ModelSplit,
  state: SplitState,
): { largest: number; over: number } {
  const last = state.last?.model === m.model ? state.last : undefined;
  return {
    largest:
      last === undefined
        ? m.priorLargest
        : Math.max(m.priorLargest, last.prompt),
    over: m.priorOver + (last !== undefined && state.lastOver === true ? 1 : 0),
  };
}

const flat = (m: ModelSplit, state: SplitState, cap?: number): SplitOrigin => {
  const { largest, over } = figuresOf(m, state);
  return {
    model: m.model,
    firstPrompt: m.firstPrompt,
    largestPrompt: largest,
    ...(cap === undefined ? {} : { overCap: over }),
    lowRequests: m.low.requests,
    lowInput: m.low.input,
    lowCacheWrite5m: m.low.cacheWrite5m,
    lowCacheWrite1h: m.low.cacheWrite1h,
    lowCacheRead: m.low.cacheRead,
    lowOutput: m.low.output,
    highRequests: m.high.requests,
    highInput: m.high.input,
    highCacheWrite5m: m.high.cacheWrite5m,
    highCacheWrite1h: m.high.cacheWrite1h,
    highCacheRead: m.high.cacheRead,
    highOutput: m.high.output,
  };
};

export function readingsOf(state: SplitState, cap?: number): SplitOrigin[] {
  return state.models.map((m) => flat(m, state, cap));
}

const isCounted = (m: unknown): boolean => {
  const { priorLargest, priorOver } = (m ?? {}) as Partial<ModelSplit>;
  return Number.isSafeInteger(priorLargest) && Number.isSafeInteger(priorOver);
};

function parseSplit(text: string): SplitState {
  try {
    const value = JSON.parse(text) as Partial<SplitState>;
    const { offset, models, last, lastOver } = value;
    return typeof offset === "number" &&
      Number.isSafeInteger(offset) &&
      offset >= 0 &&
      Array.isArray(models) &&
      models.every(isCounted)
      ? {
          offset,
          models,
          ...(last === undefined ? {} : { last, lastOver: lastOver === true }),
        }
      : EMPTY_SPLIT;
  } catch {
    return EMPTY_SPLIT;
  }
}

export async function readSplit(
  fs: FileSystem,
  path: unknown,
  stateFile: string,
  cap?: number,
): Promise<SplitOrigin[]> {
  try {
    if (typeof path !== "string" || path === "") {
      return [];
    }
    const before = await fs
      .readFile(stateFile)
      .then(parseSplit, () => EMPTY_SPLIT);
    const chunk = await fs.readFrom(path, before.offset);
    const after = advanceSplit(before, chunk, cap);
    if (after.offset !== before.offset) {
      await fs.writeFile(stateFile, JSON.stringify(after));
    }
    const earlier = new Map(
      readingsOf(before, cap).map((r) => [r.model, JSON.stringify(r)]),
    );
    return readingsOf(after, cap).filter(
      (r) => earlier.get(r.model) !== JSON.stringify(r),
    );
  } catch {
    return [];
  }
}
