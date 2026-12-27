export interface ProcessEntry {
  readonly parent: number;
  readonly name: string;
  readonly program: string | undefined;
}

export type StartValues = ReadonlyMap<string, string>;

export interface ProcessTable {
  readonly pid: number;
  entry(pid: number): Promise<ProcessEntry | undefined>;
  startValues(
    pid: number,
    names: readonly string[],
  ): Promise<StartValues | undefined>;
}

export interface ProcessSources {
  readonly platform: NodeJS.Platform;
  readonly pid: number;
  readonly readFile: (path: string) => Promise<string>;
  readonly readlink: (path: string) => Promise<string>;
}

type Reader = Pick<ProcessTable, "entry" | "startValues">;

const UNREADABLE: readonly unknown[] = ["ENOENT", "ESRCH", "EACCES", "EPERM"];

const unread =
  (path: string) =>
  (error: unknown): undefined => {
    if (UNREADABLE.includes((error as NodeJS.ErrnoException).code)) {
      return undefined;
    }
    throw new Error(
      `Reading ${path} failed: ${(error as Error).message}. Remove the cause of that error, such as too many open files, then rerun the command.`,
      { cause: error },
    );
  };

function pick(
  entries: readonly string[],
  names: readonly string[],
): StartValues | undefined {
  const values = new Map<string, string>();
  for (const entry of entries) {
    const name = names.find((known) => entry.startsWith(`${known}=`));
    if (name === undefined) {
      continue;
    }
    if (values.has(name)) {
      return undefined;
    }
    values.set(name, entry.slice(name.length + 1));
  }
  return values;
}

function linux({ readFile, readlink }: ProcessSources): Reader {
  const read = (path: string) => readFile(path).catch(unread(path));
  return {
    async entry(pid) {
      const status = (await read(`/proc/${pid}/status`)) ?? "";
      const name = /^Name:\t(.*)$/m.exec(status)?.[1];
      const parent = /^PPid:\t(\d+)$/m.exec(status)?.[1];
      if (name === undefined || parent === undefined) {
        return undefined;
      }
      const exe = `/proc/${pid}/exe`;
      const program = await readlink(exe).catch(unread(exe));
      return { parent: Number(parent), name, program };
    },
    async startValues(pid, names) {
      const environ = await read(`/proc/${pid}/environ`);
      return environ === undefined || environ === ""
        ? undefined
        : pick(environ.split("\0"), names);
    },
  };
}

const blind: Reader = {
  entry: () => Promise.resolve(undefined),
  startValues: () => Promise.resolve(undefined),
};

export function processTable(sources: ProcessSources): ProcessTable {
  const reader = sources.platform === "linux" ? linux(sources) : blind;
  return { pid: sources.pid, ...reader };
}
