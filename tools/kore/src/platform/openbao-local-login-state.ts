import { join } from "node:path";
import { recordName } from "./openbao-local-login-names.js";

export interface StateFiles {
  exists: (path: string) => Promise<boolean>;
  read: (path: string) => Promise<string>;
  write: (path: string, text: string) => Promise<void>;
  makeDirectory: (path: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
}

export interface RecordData {
  namespaceMadeByRun: boolean;
  passed: string[];
}

export function recordPath(directory: string): string {
  return join(directory, recordName);
}

function refusal(path: string): Error {
  return new Error(
    `The record ${path} is not a record of this proof, so the proof cannot tell which steps passed. Ask the lead how to proceed. Nothing is changed.`,
  );
}

function parseRecord(text: string, path: string): RecordData {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw refusal(path);
  }
  if (typeof body !== "object" || body === null) {
    throw refusal(path);
  }
  const { namespaceMadeByRun, passed } = body as Record<string, unknown>;
  if (
    typeof namespaceMadeByRun !== "boolean" ||
    !Array.isArray(passed) ||
    !passed.every((step) => typeof step === "string")
  ) {
    throw refusal(path);
  }
  return { namespaceMadeByRun, passed: [...passed] };
}

export class StateRecord {
  private constructor(
    private readonly path: string,
    private readonly files: StateFiles,
    private readonly data: RecordData,
  ) {}

  static async load(
    path: string,
    files: StateFiles,
  ): Promise<StateRecord | undefined> {
    if (!(await files.exists(path))) {
      return undefined;
    }
    const data = parseRecord(await files.read(path), path);
    return new StateRecord(path, files, data);
  }

  static async create(path: string, files: StateFiles): Promise<StateRecord> {
    const record = new StateRecord(path, files, {
      namespaceMadeByRun: false,
      passed: [],
    });
    await record.save();
    return record;
  }

  get namespaceMadeByRun(): boolean {
    return this.data.namespaceMadeByRun;
  }

  hasPassed(step: string): boolean {
    return this.data.passed.includes(step);
  }

  passedSteps(): string[] {
    return [...this.data.passed];
  }

  async markPassed(step: string): Promise<void> {
    if (!this.hasPassed(step)) {
      this.data.passed.push(step);
    }
    await this.save();
  }

  async markNamespaceMade(): Promise<void> {
    this.data.namespaceMadeByRun = true;
    await this.save();
  }

  async resetForStart(keep: string): Promise<void> {
    this.data.passed = this.data.passed.filter((step) => step === keep);
    this.data.namespaceMadeByRun = false;
    await this.save();
  }

  private async save(): Promise<void> {
    await this.files.write(
      this.path,
      `${JSON.stringify(this.data, null, 2)}\n`,
    );
  }
}
