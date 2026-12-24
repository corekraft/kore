import { basename } from "node:path";
import type { Runner } from "./runner.js";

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
  readonly runner: Runner;
  readonly readFile: (path: string) => Promise<string>;
  readonly readlink: (path: string) => Promise<string>;
}

type Reader = Pick<ProcessTable, "entry" | "startValues">;

const PS = "/bin/ps";

const unread = () => undefined;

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
  return {
    async entry(pid) {
      const status =
        (await readFile(`/proc/${pid}/status`).catch(unread)) ?? "";
      const name = /^Name:\t(.*)$/m.exec(status)?.[1];
      const parent = /^PPid:\t(\d+)$/m.exec(status)?.[1];
      if (name === undefined || parent === undefined) {
        return undefined;
      }
      const program = await readlink(`/proc/${pid}/exe`).catch(unread);
      return { parent: Number(parent), name, program };
    },
    async startValues(pid, names) {
      const environ = await readFile(`/proc/${pid}/environ`).catch(unread);
      return environ === undefined || environ === ""
        ? undefined
        : pick(environ.split("\0"), names);
    },
  };
}

function mac({ runner }: ProcessSources): Reader {
  const ps = async (flags: readonly string[], pid: number) => {
    const done = await runner.run(PS, [...flags, "-p", String(pid)], {
      env: {},
    });
    return done.code === 0 ? done.stdout.replace(/\n+$/, "") : undefined;
  };
  return {
    async entry(pid) {
      const shown = await ps(["-ww", "-o", "ppid=", "-o", "comm="], pid);
      const [, parent, program] = /^\s*(\d+)\s+(.+)$/.exec(shown ?? "") ?? [];
      return parent === undefined || program === undefined
        ? undefined
        : { parent: Number(parent), name: basename(program), program };
    },
    async startValues(pid, names) {
      const args = await ps(["-ww", "-o", "command="], pid);
      const all = await ps(["-E", "-ww", "-o", "command="], pid);
      return args === undefined || all?.startsWith(`${args} `) !== true
        ? undefined
        : pick(all.slice(args.length + 1).split(" "), names);
    },
  };
}

const blind: Reader = {
  entry: () => Promise.resolve(undefined),
  startValues: () => Promise.resolve(undefined),
};

const READERS: Partial<
  Record<NodeJS.Platform, (sources: ProcessSources) => Reader>
> = { linux, darwin: mac };

export function processTable(sources: ProcessSources): ProcessTable {
  const reader = READERS[sources.platform]?.(sources) ?? blind;
  return { pid: sources.pid, ...reader };
}
