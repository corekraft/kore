const DAY_MS = 86_400_000;

export interface Listed<T> {
  entries: T[];
  full: boolean;
}

export type ListWindow<T> = (
  from: string,
  to: string,
) => Promise<Listed<T> | string>;

export const dayOf = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 10);

const dayMs = (day: string): number => Date.parse(`${day}T00:00:00Z`);

export async function readDayWindows<T>(
  from: string,
  to: string,
  read: ListWindow<T>,
  refuse: (day: string, count: number) => string,
): Promise<T[] | string> {
  const got = await read(from, to);
  if (typeof got === "string") {
    return got;
  }
  if (!got.full) {
    return got.entries;
  }
  if (from === to) {
    return refuse(from, got.entries.length);
  }
  const halfDays = Math.floor((dayMs(to) - dayMs(from)) / DAY_MS / 2);
  const middle = dayOf(dayMs(from) + halfDays * DAY_MS);
  const earlier = await readDayWindows(from, middle, read, refuse);
  if (typeof earlier === "string") {
    return earlier;
  }
  const next = dayOf(dayMs(middle) + DAY_MS);
  const later = await readDayWindows(next, to, read, refuse);
  if (typeof later === "string") {
    return later;
  }
  return [...earlier, ...later];
}
