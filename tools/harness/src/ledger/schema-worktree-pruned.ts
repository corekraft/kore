import type { Kind } from "./schema-kinds.js";

const WORKTREE_PRUNED_KINDS: readonly Kind[] = ["worktree.pruned"];

const PATH = /^[\w./-]{1,512}$/;
const BRANCH = /^[\w./-]{1,255}$/;
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/** The worktree.pruned fields of an event: the removed worktree's path, its branch, and the commit it was pruned at. */
export interface WorktreePrunedOrigin {
  path: string;
  branch: string;
  sha: string;
}

/** The worktree.pruned payload: the path, the branch and the full commit name. All are required. */
export const WORKTREE_PRUNED_RULES = [
  {
    field: "path",
    check: (v: unknown) => typeof v === "string" && PATH.test(v),
    hint: "must be a worktree path of letters, digits or . _ / - up to 512 characters",
    kinds: WORKTREE_PRUNED_KINDS,
  },
  {
    field: "branch",
    check: (v: unknown) => typeof v === "string" && BRANCH.test(v),
    hint: "must be a branch name of letters, digits or . _ / - up to 255 characters",
    kinds: WORKTREE_PRUNED_KINDS,
  },
  {
    field: "sha",
    check: (v: unknown) => typeof v === "string" && COMMIT.test(v),
    hint: "must be a full commit name of 40 or 64 lowercase hex digits",
    kinds: WORKTREE_PRUNED_KINDS,
  },
] as const;
