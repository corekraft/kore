/**
 * The adapter from graph's GitHub reader to the unblock counter (plan 18 Step 2).
 * It turns the issues the reader returned (#2190) into the counter's edge list and
 * open-item set, so there is one GitHub reader, not two. Pure: the caller passes the
 * reader's issues in, so nothing here calls GitHub or changes its input.
 */
import type { IssueInput } from "../plan/index.js";
import type { UnblockEdge, UnblockInput } from "./unblock.js";

/** The label graph reads for a link that exists only because two tickets share a file. */
const HOT_FILE_LABEL = "edge:hot-file";

/**
 * The counter's input for the reader's issues. Each blocked-by link becomes one
 * edge from the blocker to the item that waits on it, flagged hot-file when that
 * item carries `edge:hot-file`; a link repeated in one item's list counts once.
 * The open set holds the open issues, so every other number is closed. Links
 * come out in reader order, and a link whose blocker is not in the list stays,
 * since the counter reads an unlisted number as closed.
 */
export const unblockInputOf = (issues: readonly IssueInput[]): UnblockInput => {
  const edges: UnblockEdge[] = [];
  for (const issue of issues) {
    const hotFile = issue.labels.includes(HOT_FILE_LABEL);
    for (const blocker of new Set(issue.blockedBy)) {
      edges.push({ blocker, blocked: issue.number, hotFile });
    }
  }
  const open = new Set(
    issues
      .filter((issue) => issue.state === "open")
      .map((issue) => issue.number),
  );
  return { edges, open };
};
