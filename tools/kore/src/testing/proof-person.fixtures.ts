import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";

export interface Call {
  command: string;
  args: readonly string[];
  input: string;
}

export function recording({
  failRollout = false,
  configMap = "",
}: { failRollout?: boolean; configMap?: string } = {}) {
  const calls: Call[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({ command, args, input: String(options?.input ?? "") });
      if (failRollout && args.includes("status")) {
        return Promise.reject(new Error("rollout did not finish"));
      }
      const stdout = args.includes("get") ? configMap : "";
      return Promise.resolve({ stdout, stderr: "", code: 0 });
    },
  };
  return { calls, runner };
}

export function fakeUsers(state: string) {
  const live = new Set<string>();
  const byUsername = new Map<string, string>();
  const passwords: string[] = [];
  const removed: string[] = [];
  const stateAtRemoval: string[] = [];
  let peak = 0;
  let made = 0;
  const users = {
    create: (username: string, password: string): Promise<string> => {
      made += 1;
      const subject = `subject-${made}`;
      passwords.push(password);
      byUsername.set(username, subject);
      live.add(subject);
      peak = Math.max(peak, live.size);
      return Promise.resolve(subject);
    },
    findIdByUsername: (username: string): Promise<string | undefined> => {
      const subject = byUsername.get(username);
      return Promise.resolve(
        subject !== undefined && live.has(subject) ? subject : undefined,
      );
    },
    remove: async (subject: string): Promise<void> => {
      stateAtRemoval.push(
        await readFile(join(state, "proof-person.json"), "utf8").catch(
          () => "",
        ),
      );
      removed.push(subject);
      live.delete(subject);
    },
  };
  const seed = (username: string): void => {
    const subject = `subject-seed-${username}`;
    byUsername.set(username, subject);
    live.add(subject);
    peak = Math.max(peak, live.size);
  };
  return {
    users,
    seed,
    live,
    passwords,
    removed,
    stateAtRemoval,
    peak: () => peak,
  };
}

export async function emptyState(): Promise<string> {
  return mkdtemp(join(tmpdir(), "proof-person-"));
}
