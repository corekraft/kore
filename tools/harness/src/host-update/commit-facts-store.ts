import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { CheckRunFact, PullRequestFact } from "./accept-rule.js";

export interface CommitFacts {
  pullRequests: readonly PullRequestFact[];
  runs: readonly CheckRunFact[];
}

export interface CommitFactsStore {
  get(sha: string): CommitFacts | undefined;
  put(sha: string, facts: CommitFacts): Promise<void>;
  keep(shas: readonly string[]): Promise<void>;
}

interface StoreFile {
  installed: string;
  commits: Record<string, CommitFacts>;
}

export async function openCommitFactsStore(
  path: string,
  installed: string | undefined,
): Promise<CommitFactsStore> {
  const commits =
    installed === undefined ? new Map() : await readCommits(path, installed);

  const save = async (storedInstalled: string): Promise<void> => {
    await mkdir(dirname(path), { recursive: true });
    const stored: StoreFile = {
      installed: storedInstalled,
      commits: Object.fromEntries(commits),
    };
    const temporary = `${path}.tmp`;
    await writeFile(temporary, JSON.stringify(stored));
    await rename(temporary, path);
  };

  return {
    get: (sha) => commits.get(sha),
    put: async (sha, facts) => {
      if (installed === undefined) {
        return;
      }
      commits.set(sha, facts);
      await save(installed);
    },
    keep: async (shas) => {
      if (installed === undefined) {
        return;
      }
      for (const sha of commits.keys()) {
        if (!shas.includes(sha)) {
          commits.delete(sha);
        }
      }
      await save(installed);
    },
  };
}

async function readCommits(
  path: string,
  installed: string,
): Promise<Map<string, CommitFacts>> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return new Map();
    }
    throw error;
  }
  const stored = parseStoreFile(text);
  if (stored === undefined || stored.installed !== installed) {
    return new Map();
  }
  return new Map(Object.entries(stored.commits));
}

function parseStoreFile(text: string): StoreFile | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  return isStoreFile(value) ? value : undefined;
}

function isStoreFile(value: unknown): value is StoreFile {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { installed, commits } = value as Record<string, unknown>;
  return (
    typeof installed === "string" &&
    typeof commits === "object" &&
    commits !== null &&
    !Array.isArray(commits) &&
    Object.values(commits).every(isCommitFacts)
  );
}

function isCommitFacts(value: unknown): value is CommitFacts {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { pullRequests, runs } = value as Record<string, unknown>;
  return Array.isArray(pullRequests) && Array.isArray(runs);
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
