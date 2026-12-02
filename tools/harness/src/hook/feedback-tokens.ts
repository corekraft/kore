import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";

export const tokenStateFile = (session: unknown): string =>
  join(
    tmpdir(),
    `kore-tokens-${(typeof session === "string" ? session : "default").replace(/[^\w.-]/g, "_")}.json`,
  );

export interface TokenState {
  offset: number;
  total: number;
  lastId?: string;
  lastTokens?: number;
}

export const EMPTY: TokenState = { offset: 0, total: 0 };

function usageOf(raw: string): { id?: string; tokens: number } | undefined {
  try {
    const value = JSON.parse(raw) as {
      type?: unknown;
      message?: { id?: unknown; usage?: Record<string, unknown> };
    };
    const usage = value.message?.usage;
    if (value.type !== "assistant" || usage === undefined) {
      return undefined;
    }
    const count = (key: string) => {
      const n = usage[key];
      return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
    };
    const id = value.message?.id;
    return {
      ...(typeof id === "string" ? { id } : {}),
      tokens:
        count("input_tokens") +
        count("output_tokens") +
        count("cache_creation_input_tokens"),
    };
  } catch {
    return undefined;
  }
}

export function advance(state: TokenState, text: string): TokenState {
  const end = text.lastIndexOf("\n") + 1;
  let { total, lastId, lastTokens } = state;
  for (const raw of text.slice(0, end).split("\n")) {
    const usage = usageOf(raw);
    if (usage === undefined) {
      continue;
    }
    total +=
      usage.id !== undefined && usage.id === lastId
        ? usage.tokens - (lastTokens ?? 0)
        : usage.tokens;
    lastId = usage.id;
    lastTokens = usage.tokens;
  }
  return {
    offset: state.offset + Buffer.byteLength(text.slice(0, end)),
    total,
    ...(lastId === undefined ? {} : { lastId }),
    ...(lastTokens === undefined ? {} : { lastTokens }),
  };
}

function parseState(text: string): TokenState {
  try {
    const value = JSON.parse(text) as Partial<TokenState>;
    const { offset, total, lastId, lastTokens } = value;
    return typeof offset === "number" &&
      typeof total === "number" &&
      Number.isSafeInteger(offset) &&
      offset >= 0 &&
      total >= 0
      ? {
          offset,
          total,
          ...(typeof lastId === "string" ? { lastId } : {}),
          ...(typeof lastTokens === "number" ? { lastTokens } : {}),
        }
      : EMPTY;
  } catch {
    return EMPTY;
  }
}

export async function readTokens(
  fs: FileSystem,
  path: unknown,
  stateFile: string,
): Promise<{ total: number; grew: boolean }> {
  try {
    if (typeof path !== "string" || path === "") {
      return { total: 0, grew: false };
    }
    const before = await fs.readFile(stateFile).then(parseState, () => EMPTY);
    const chunk = await fs.readFrom(path, before.offset);
    const after = advance(before, chunk);
    if (after.offset !== before.offset) {
      await fs.writeFile(stateFile, JSON.stringify(after));
    }
    return {
      total: after.total,
      grew: after.total !== before.total,
    };
  } catch {
    return { total: 0, grew: false };
  }
}
