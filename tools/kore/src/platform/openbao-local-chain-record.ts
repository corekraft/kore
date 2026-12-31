import { chainStateDirectoryName } from "./openbao-local-login-names.js";
import { recordPath, type StateFiles } from "./openbao-local-login-state.js";
import type { ChainRecord } from "./openbao-local-chain-run.js";
import { stepListVersion } from "./openbao-local-chain-steps.js";
import type {
  NamespaceEntry,
  NamespaceRecord,
} from "./openbao-local-chain-namespaces.js";
import type {
  KeptRecord,
  KeptWritten,
  WayBackRecord,
} from "./openbao-local-chain-way-back.js";

export function chainStateRoot(root: string): string {
  return `${root}/${chainStateDirectoryName}`;
}

type Namespaces = Record<string, NamespaceEntry>;

interface ChainData {
  passed: string[];
  written: string[];
  namespaces: Namespaces;
  keptWritten: KeptWritten | undefined;
}

function refusal(path: string): Error {
  return new Error(
    `The record ${path} is not a record of this proof, so the proof cannot tell which steps passed. Ask the lead how to proceed. Nothing is changed.`,
  );
}

function versionRefusal(path: string, found: unknown): Error {
  const label = found === undefined ? "none" : JSON.stringify(found);
  return new Error(
    `The record ${path} has step list version ${label}, and this tool needs version ${stepListVersion}. No step runs, and nothing is changed. Way back: mise run secrets-local-chain-way-back. Then the owner-main session clears the record at ${path} by hand. This tool does not delete it.`,
  );
}

function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isEntry(value: unknown): value is NamespaceEntry {
  const entry = value as Partial<NamespaceEntry> | null;
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof entry.createdByRun === "boolean" &&
    typeof entry.uid === "string"
  );
}

function isNamespaces(value: unknown): value is Namespaces {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isEntry)
  );
}

function isKept(value: unknown): value is KeptWritten | undefined {
  if (value === undefined) {
    return true;
  }
  const kept = value as Partial<KeptWritten> | null;
  return (
    typeof kept === "object" &&
    kept !== null &&
    typeof kept.namespaceUid === "string" &&
    isStringList(kept.paths)
  );
}

function parseChainRecord(text: string, path: string): ChainData {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw refusal(path);
  }
  if (typeof body !== "object" || body === null) {
    throw refusal(path);
  }
  const version = (body as { version?: unknown }).version;
  if (version !== stepListVersion) {
    throw versionRefusal(path, version);
  }
  const {
    passed,
    written = [],
    namespaces = {},
    keptWritten,
  } = body as Record<string, unknown>;
  if (
    !isStringList(passed) ||
    !isStringList(written) ||
    !isNamespaces(namespaces) ||
    !isKept(keptWritten)
  ) {
    throw refusal(path);
  }
  return {
    passed: [...passed],
    written: [...written],
    namespaces,
    keptWritten,
  };
}

export class ChainRecordFile
  implements ChainRecord, NamespaceRecord, WayBackRecord, KeptRecord
{
  private constructor(
    private readonly path: string,
    private readonly files: StateFiles,
    private readonly data: ChainData,
  ) {}

  static async load(
    path: string,
    files: StateFiles,
  ): Promise<ChainRecordFile | undefined> {
    if (!(await files.exists(path))) {
      return undefined;
    }
    const data = parseChainRecord(await files.read(path), path);
    return new ChainRecordFile(path, files, data);
  }

  static async create(
    path: string,
    files: StateFiles,
  ): Promise<ChainRecordFile> {
    const record = new ChainRecordFile(path, files, emptyData(undefined));
    await record.save();
    return record;
  }

  hasPassed(key: string): boolean {
    return this.data.passed.includes(key);
  }

  async markPassed(key: string): Promise<void> {
    if (!this.hasPassed(key)) {
      this.data.passed.push(key);
    }
    await this.save();
  }

  hasWritten(path: string): boolean {
    return (
      this.data.written.includes(path) ||
      this.data.keptWritten?.paths.includes(path) === true
    );
  }

  async markWritten(path: string): Promise<void> {
    if (!this.hasWritten(path)) {
      this.data.written.push(path);
    }
    await this.save();
  }

  writtenPaths(): string[] {
    return [...this.data.written];
  }

  keptWritten(): KeptWritten | undefined {
    return this.data.keptWritten;
  }

  async dropKept(): Promise<void> {
    this.data.keptWritten = undefined;
    await this.save();
  }

  namespaceEntry(name: string): NamespaceEntry | undefined {
    return this.data.namespaces[name];
  }

  async markNamespace(name: string, entry: NamespaceEntry): Promise<void> {
    this.data.namespaces[name] = entry;
    await this.save();
  }

  async forgetNamespace(name: string): Promise<void> {
    delete this.data.namespaces[name];
    await this.save();
  }

  async startAgain(kept: KeptWritten | undefined): Promise<void> {
    Object.assign(this.data, emptyData(kept));
    await this.save();
  }

  private async save(): Promise<void> {
    await this.files.write(
      this.path,
      `${JSON.stringify({ version: stepListVersion, ...this.data }, null, 2)}\n`,
    );
  }
}

function emptyData(kept: KeptWritten | undefined): ChainData {
  return { passed: [], written: [], namespaces: {}, keptWritten: kept };
}

export async function openChainRecord(
  stateRoot: string,
  files: StateFiles,
): Promise<ChainRecordFile> {
  await files.makeDirectory(stateRoot);
  const path = recordPath(stateRoot);
  return (
    (await ChainRecordFile.load(path, files)) ??
    (await ChainRecordFile.create(path, files))
  );
}

export async function readChainRecord(
  stateRoot: string,
  files: StateFiles,
): Promise<ChainRecordFile | undefined> {
  return ChainRecordFile.load(recordPath(stateRoot), files);
}
