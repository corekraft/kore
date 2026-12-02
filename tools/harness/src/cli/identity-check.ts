export type IdentityCommand = (
  command: string,
  args: string[],
  input?: string,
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
  matches(path: string): boolean;
  compare(change: IdentityChange, context: IdentityContext): string | null;
}

export class IdentityCheck {
  private readonly run: IdentityCommand;
  private readonly comparers: readonly IdentityComparer[];

  constructor(run: IdentityCommand, comparers: readonly IdentityComparer[]) {
    this.run = run;
    this.comparers = comparers;
  }

  check(
    baseRef: string,
    headRef: string,
  ): { checked: number; failures: { path: string; reason: string }[] } {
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
    const failures = [];
    for (let i = 0; i < fields.length; i += 2) {
      const [record, path] = [fields[i], fields[i + 1]];
      const [beforeMode, afterMode, before, after, status] =
        record?.slice(1).split(" ") ?? [];
      if (path === undefined || before === undefined || after === undefined) {
        throw new Error("git diff returned a malformed file change");
      }
      const reason =
        status === "M" &&
        beforeMode === afterMode &&
        (afterMode === "100644" || afterMode === "100755")
          ? this.compare({ path, before, after }, context)
          : "not a content-only change to an existing regular file";
      if (reason !== null) {
        failures.push({ path, reason });
      }
    }
    return { checked: fields.length / 2, failures };
  }

  private compare(
    change: IdentityChange,
    context: IdentityContext,
  ): string | null {
    const comparer = this.comparers.find((candidate) =>
      candidate.matches(change.path),
    );
    if (!comparer) {
      return "no identity comparer for this path";
    }
    try {
      return comparer.compare(change, context);
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }
      return error.message;
    }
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
