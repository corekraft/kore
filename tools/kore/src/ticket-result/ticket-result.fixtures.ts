import { createHash } from "node:crypto";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CommandError } from "../runtime/index.js";
import type { Runner, RunResult } from "../runtime/index.js";

export const BASE = "a".repeat(40);
export const COMMIT = "c".repeat(40);
export const MIB = 1024 * 1024;

export interface Entry {
  path: string;
  text?: string;
  mode?: string;
  deleted?: true;
}

const sha = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

export function digestOf(files: Entry[], ticket = 1234): string {
  const sorted = [...files].sort((a, b) =>
    Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)),
  );
  const lines = sorted.map((file) =>
    file.deleted
      ? `${file.path}\0deleted\n`
      : `${file.path}\0${file.mode ?? "100644"}\0${sha(file.text ?? "")}\n`,
  );
  return sha(`${ticket}\n${BASE}\n${lines.join("")}`);
}

export function resultOf(
  files: Entry[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const ticket = (overrides.ticket as number | undefined) ?? 1234;
  const encoded = files.map((file) =>
    file.deleted
      ? { path: file.path, deleted: true }
      : {
          path: file.path,
          mode: file.mode ?? "100644",
          content: Buffer.from(file.text ?? "").toString("base64"),
        },
  );
  return {
    ticket,
    base: BASE,
    digest: overrides.digest ?? digestOf(files, ticket),
    files: encoded,
    named: files.map((file) => file.path),
    ...overrides,
  };
}

const reply = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

export class FakeGit implements Runner {
  readonly calls: string[][] = [];
  scan = "";
  scanFails = false;
  scanFailsWithCode: string | undefined;
  scanFailsWithName: string | undefined;
  worktreeRemoveFails = false;
  status = "";
  commitError = "";
  committed = false;

  constructor(
    private readonly base: Entry[] = [],
    private readonly links: Record<string, string> = {},
  ) {}

  async run(command: string, args: readonly string[]): Promise<RunResult> {
    this.calls.push([command, ...args]);
    if (command === "trufflehog") {
      return this.handleTruffleHog();
    }
    return this.handleGit(args);
  }

  private handleTruffleHog(): RunResult {
    if (this.scanFails) {
      throw Object.assign(new Error("spawn trufflehog ENOENT"), {
        code: "ENOENT",
      });
    }
    if (this.scanFailsWithCode) {
      const code = parseInt(this.scanFailsWithCode, 10) || 1;
      const result: RunResult = { stdout: "", stderr: "failed", code };
      throw new CommandError("trufflehog", [], result);
    }
    if (this.scanFailsWithName) {
      const error = new Error("scan failed");
      error.name = this.scanFailsWithName;
      throw error;
    }
    return reply(this.scan);
  }

  private async handleGit(args: readonly string[]): Promise<RunResult> {
    const [, , subcommand = "", ...rest] = args;
    if (subcommand === "worktree") {
      return this.handleWorktree(rest);
    }
    if (subcommand === "commit") {
      return this.handleCommit();
    }
    if (subcommand === "rev-parse") {
      return reply(this.committed ? COMMIT : BASE);
    }
    return reply(subcommand === "status" ? this.status : "");
  }

  private async handleWorktree(rest: readonly string[]): Promise<RunResult> {
    if (rest[0] === "add") {
      await this.checkout(String(rest[2]));
    }
    if (rest[0] === "remove" && this.worktreeRemoveFails) {
      throw new Error("failed to remove worktree");
    }
    return reply("");
  }

  private async handleCommit(): Promise<RunResult> {
    if (this.commitError !== "") {
      throw new Error(this.commitError);
    }
    this.committed = true;
    return reply("");
  }

  private async checkout(directory: string): Promise<void> {
    await mkdir(directory, { recursive: true });
    for (const file of this.base) {
      await mkdir(dirname(join(directory, file.path)), { recursive: true });
      await writeFile(join(directory, file.path), file.text ?? "");
    }
    for (const [path, target] of Object.entries(this.links)) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await symlink(target, join(directory, path));
    }
  }
}
