import { join, resolve } from "node:path";
import { CommandError, mainRoot } from "../runtime/index.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { sessionNameError } from "./names.js";
import type { Worktree } from "./worktree.js";

export interface SessionResult {
  outcome: "done" | "blocked";
  at: string;
  summary?: string;
}

export const SESSION_RECORD_VERSION = 1;

export const BACKENDS = ["herdr", "hc"] as const;
export type Backend = (typeof BACKENDS)[number];

const isBackend = (value: unknown): value is Backend =>
  BACKENDS.some((backend) => backend === value);

export interface SessionRecord {
  version?: number;
  backend?: Backend;
  name: string;
  paneId: string;
  terminal?: string;
  callerPane?: string;
  idea?: string;
  closeEventAt?: string;
  starting?: boolean;
  reportSeq?: number;
  reportBaseline?: number;
  model: string;
  role: string;
  effort: string;
  worktree?: Worktree;
  createdAt: string;
  result?: SessionResult;
  closedAt?: string;
}

export interface UnreadableRecord {
  file: string;
  reason: string;
  terminal?: string;
}

export interface SessionRecords {
  records: SessionRecord[];
  unreadable: UnreadableRecord[];
}

const STATE_DIR = ".kore/state/sessions";

function remedy(name: string, terminal: string | undefined): string {
  return terminal === undefined
    ? "it has no terminal to end, so its record stays open; pick another name."
    : `if your terminal spawned it, run \`session wait ${name}\`, then \`hc kill ${terminal}\` then \`hc rm ${terminal}\`, and the next spawn frees the name; otherwise pick another name.`;
}

function optionalFieldsTyped(record: Record<string, unknown>): boolean {
  return (
    (record.callerPane === undefined ||
      typeof record.callerPane === "string") &&
    (record.version === undefined || Number.isInteger(record.version)) &&
    (record.terminal === undefined || typeof record.terminal === "string") &&
    (record.idea === undefined || typeof record.idea === "string") &&
    (record.reportSeq === undefined || typeof record.reportSeq === "number") &&
    (record.reportBaseline === undefined ||
      typeof record.reportBaseline === "number") &&
    (record.starting === undefined || typeof record.starting === "boolean") &&
    (record.closeEventAt === undefined ||
      typeof record.closeEventAt === "string")
  );
}

function isRecord(value: unknown): value is SessionRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.name === "string" &&
    typeof record.paneId === "string" &&
    typeof record.model === "string" &&
    (record.backend === undefined || isBackend(record.backend)) &&
    (record.backend !== "hc" ||
      typeof record.terminal === "string" ||
      record.starting === true) &&
    optionalFieldsTyped(record)
  );
}

function newerVersion(value: unknown): number | undefined {
  if (typeof value !== "object" || value === null || !("version" in value)) {
    return undefined;
  }
  const { version } = value;
  return typeof version === "number" &&
    Number.isInteger(version) &&
    version > SESSION_RECORD_VERSION
    ? version
    : undefined;
}

export class SessionRegistry {
  private constructor(
    private readonly fs: FileSystem,
    private readonly dir: string,
  ) {}

  static async open(deps: CliDeps): Promise<SessionRegistry> {
    const main = await mainRoot(deps);
    if (main === undefined) {
      throw new CommandError(
        "Cannot find the main checkout to keep session state in. Run inside the repository or set KORE_ROOT to its root.",
      );
    }
    return new SessionRegistry(deps.fs, resolve(main, STATE_DIR));
  }

  private file(name: string): string {
    return join(this.dir, `${name}.json`);
  }

  async read(name: string): Promise<SessionRecord | undefined> {
    const path = this.file(name);
    if (!(await this.fs.exists(path))) {
      return undefined;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await this.fs.readFile(path));
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }
      parsed = undefined;
    }
    const newer = newerVersion(parsed);
    if (newer !== undefined) {
      throw new CommandError(
        `Session state ${path} was written by a newer harness (record version ${newer}; this harness reads version ${SESSION_RECORD_VERSION}). Update the harness, then retry.`,
      );
    }
    if (!isRecord(parsed)) {
      throw new CommandError(
        `Session state ${path} is not a valid session record; delete it and spawn the session again.`,
      );
    }
    return parsed;
  }

  async named(name: string): Promise<SessionRecords> {
    try {
      const record = await this.read(name);
      return { records: record === undefined ? [] : [record], unreadable: [] };
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      return {
        records: [],
        unreadable: [await this.unreadableRecord(name, error.message)],
      };
    }
  }

  async all(): Promise<SessionRecords> {
    const records: SessionRecord[] = [];
    const unreadable: UnreadableRecord[] = [];
    if (!(await this.fs.exists(this.dir))) {
      return { records, unreadable };
    }
    for (const file of await this.fs.readdir(this.dir)) {
      if (file.endsWith(".json")) {
        const found = await this.named(file.slice(0, -".json".length));
        records.push(...found.records);
        unreadable.push(...found.unreadable);
      }
    }
    return { records, unreadable };
  }

  private async unreadableRecord(
    name: string,
    reason: string,
  ): Promise<UnreadableRecord> {
    const file = this.file(name);
    const text = await this.fs.readFile(file).catch(() => "");
    const terminal = /"terminal"\s*:\s*"([^"]*)"/.exec(text)?.[1];
    return terminal === undefined
      ? { file, reason }
      : { file, reason, terminal };
  }

  async findByTerminal(
    terminal: string,
    name?: string,
  ): Promise<SessionRecord | undefined> {
    if (name !== undefined && sessionNameError(name) === undefined) {
      const own = await this.read(name);
      if (own?.terminal === terminal && own.closedAt === undefined) {
        return own;
      }
    }
    if (!(await this.fs.exists(this.dir))) {
      return undefined;
    }
    for (const entry of await this.fs.readdir(this.dir)) {
      const record = await this.read(entry.replace(/\.json$/, ""));
      if (record?.terminal === terminal && record.closedAt === undefined) {
        return record;
      }
    }
    return undefined;
  }

  async rebind(name: string, terminal: string): Promise<void> {
    const record = await this.read(name);
    if (record === undefined || record.closedAt !== undefined) {
      return;
    }
    await this.write({ ...record, terminal });
  }

  async write(record: SessionRecord): Promise<void> {
    await this.fs.writeFile(
      this.file(record.name),
      `${JSON.stringify(record, null, 2)}\n`,
    );
  }

  async unavailable(name: string): Promise<string | undefined> {
    const existing = await this.read(name);
    return existing === undefined || existing.closedAt !== undefined
      ? undefined
      : `A session record for ${name} (terminal ${existing.terminal ?? "none"}) already exists and is not closed; ${remedy(name, existing.terminal)}`;
  }

  async create(record: SessionRecord): Promise<void> {
    const content = `${JSON.stringify(record, null, 2)}\n`;
    try {
      await this.fs.createFile(this.file(record.name), content);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      const reason = await this.unavailable(record.name);
      if (reason !== undefined) {
        throw new CommandError(reason);
      }
      await this.write(record);
    }
  }
}
