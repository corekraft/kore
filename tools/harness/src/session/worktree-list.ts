export interface WorktreeEntry {
  readonly path: string;
  readonly branch?: string;
  readonly detached: boolean;
  readonly bare: boolean;
  readonly locked: boolean;
  readonly prunable: boolean;
}

interface Draft {
  path: string;
  branch?: string;
  detached: boolean;
  bare: boolean;
  locked: boolean;
  prunable: boolean;
}

const BRANCH_PREFIX = "refs/heads/";

export function parseWorktreeList(stdout: string): WorktreeEntry[] {
  const entries: WorktreeEntry[] = [];
  let draft: Draft | undefined;

  const finish = (): void => {
    if (draft !== undefined) {
      entries.push(draft);
      draft = undefined;
    }
  };

  for (const line of stdout.split("\n")) {
    if (line.startsWith("worktree ")) {
      finish();
      draft = {
        path: line.slice("worktree ".length),
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
      };
    } else if (draft === undefined) {
      continue;
    } else if (line === "") {
      finish();
    } else if (line === "bare") {
      draft.bare = true;
    } else if (line === "detached") {
      draft.detached = true;
    } else if (line === "locked" || line.startsWith("locked ")) {
      draft.locked = true;
    } else if (line === "prunable" || line.startsWith("prunable ")) {
      draft.prunable = true;
    } else if (line.startsWith("branch ")) {
      const ref = line.slice("branch ".length);
      draft.branch = ref.startsWith(BRANCH_PREFIX)
        ? ref.slice(BRANCH_PREFIX.length)
        : ref;
    }
  }
  finish();

  return entries;
}
