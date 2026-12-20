export type Raw = Record<string, unknown>;

export type Got<T> = { ok: true; value: T } | { ok: false; message: string };

export const records = (value: unknown): Raw[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Raw => typeof item === "object" && item !== null,
      )
    : [];

export const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Raw)[key] : undefined;

export const iso = (ms: number): string =>
  new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
