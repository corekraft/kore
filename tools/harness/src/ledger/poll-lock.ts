import type { Clock, FileSystem } from "../runtime/index.js";

export const STALE_LOCK_MS = 60_000;

export type Held =
  | {
      ok: true;
      refresh(): Promise<void>;
      release(): Promise<void>;
    }
  | { ok: false; message: string };

const isExists = (error: unknown) =>
  (error as NodeJS.ErrnoException).code === "EEXIST";

async function isStale(
  fs: FileSystem,
  clock: Clock,
  path: string,
): Promise<boolean> {
  const taken = Date.parse(await fs.readFile(path).catch(() => ""));
  return Number.isNaN(taken) || clock.now().getTime() - taken > STALE_LOCK_MS;
}

export async function acquire(
  fs: FileSystem,
  clock: Clock,
  path: string,
): Promise<Held> {
  const busy = {
    ok: false as const,
    message: `Another poll holds ${path}. Wait for it, or delete the file if no poll is running.`,
  };
  for (const attempt of [0, 1]) {
    try {
      await fs.createFile(path, clock.now().toISOString());
      return {
        ok: true,
        refresh: () => fs.writeFile(path, clock.now().toISOString()),
        release: () => fs.remove(path),
      };
    } catch (error) {
      if (!isExists(error)) {
        throw error;
      }
    }
    if (attempt === 1 || !(await isStale(fs, clock, path))) {
      return busy;
    }
    await fs.remove(path);
  }
  return busy;
}
