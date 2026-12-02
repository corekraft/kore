export interface IdentityCommandOptions {
  output: "stderr";
  acceptExitCodes: readonly number[];
}

export type IdentityCommand = (
  command: string,
  args: string[],
  input?: string,
  options?: IdentityCommandOptions | string,
) => string;

export interface IdentityChange {
  path: string;
  before: string;
  after: string;
}

export interface IdentityContext {
  base: string;
  head: string;
  readBlob: (id: string) => string;
}

export interface IdentityComparer {
  language(path: string): string | null;
  compare(change: IdentityChange, context: IdentityContext): string | null;
}

export interface IdentityEntry {
  path: string;
  beforeMode: string;
  afterMode: string;
  before: string;
  after: string;
  status: string;
}

export interface IdentitySplit {
  proven(
    entries: readonly IdentityEntry[],
    context: IdentityContext,
  ): ReadonlySet<string>;
}

interface IdentityFileResult {
  path: string;
  result: "identical" | "different" | "unsupported";
  language: string | null;
  reason?: string;
}

function expectedVerdict(error: unknown): error is Error {
  return error instanceof Error && "verdict" in error && error.verdict === true;
}

export class IdentityCheck {
  private readonly run: IdentityCommand;
  private readonly comparers: readonly IdentityComparer[];
  private readonly split: IdentitySplit | undefined;

  constructor(
    run: IdentityCommand,
    comparers: readonly IdentityComparer[],
    split?: IdentitySplit,
  ) {
    this.run = run;
    this.comparers = comparers;
    this.split = split;
  }

  check(
    baseRef: string,
    headRef: string,
    paths: readonly string[] = [],
  ): { files: IdentityFileResult[] } {
    const base = this.commit(baseRef);
    const head = this.commit(headRef);
    const fields = this.git(
      "diff",
      "--raw",
      "--no-abbrev",
      "--no-renames",
      "--ignore-submodules=none",
      "-z",
      base,
      head,
      "--",
    )
      .split("\0")
      .slice(0, -1);
    const context = {
      base,
      head,
      readBlob: (id: string) => this.git("cat-file", "blob", id),
    };
    const entries = this.entries(fields);
    const proven = this.split?.proven(entries, context) ?? new Set<string>();
    const selected = new Set(paths);
    const files: IdentityFileResult[] = [];
    for (const entry of entries) {
      if (selected.size !== 0 && !selected.has(entry.path)) {
        continue;
      }
      files.push(this.result(entry, context, proven));
    }
    return { files };
  }

  private entries(fields: string[]): IdentityEntry[] {
    const entries: IdentityEntry[] = [];
    for (let i = 0; i < fields.length; i += 2) {
      const [record, path] = [fields[i], fields[i + 1]];
      const [beforeMode, afterMode, before, after, status] =
        record?.slice(1).split(" ") ?? [];
      if (
        path === undefined ||
        beforeMode === undefined ||
        afterMode === undefined ||
        before === undefined ||
        after === undefined ||
        status === undefined
      ) {
        throw new Error("git diff returned a malformed file change");
      }
      entries.push({ path, beforeMode, afterMode, before, after, status });
    }
    return entries;
  }

  private result(
    entry: IdentityEntry,
    context: IdentityContext,
    proven: ReadonlySet<string>,
  ): IdentityFileResult {
    const { path, beforeMode, afterMode, before, after, status } = entry;
    if (proven.has(path)) {
      return { path, result: "identical", language: "helm" };
    }
    const contentOnly =
      status === "M" &&
      beforeMode === afterMode &&
      (afterMode === "100644" || afterMode === "100755");
    return this.compare({ path, before, after }, context, contentOnly);
  }

  private compare(
    change: IdentityChange,
    context: IdentityContext,
    contentOnly: boolean,
  ): IdentityFileResult {
    const { path } = change;
    for (const comparer of this.comparers) {
      const language = comparer.language(path);
      if (language === null) {
        continue;
      }
      if (!contentOnly) {
        return {
          path,
          result: "different",
          language,
          reason: "not a content-only change to an existing regular file",
        };
      }
      try {
        const reason = comparer.compare(change, context);
        return reason === null
          ? { path, result: "identical", language }
          : { path, result: "different", language, reason };
      } catch (error) {
        if (!expectedVerdict(error)) {
          throw error;
        }
        return { path, result: "unsupported", language, reason: error.message };
      }
    }
    return {
      path,
      result: "unsupported",
      language: null,
      reason: "no identity comparer for this path",
    };
  }

  private commit(ref: string): string {
    return this.git(
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${ref}^{commit}`,
    ).trim();
  }

  private git(...args: string[]): string {
    return this.run("git", ["--no-replace-objects", ...args]);
  }
}
