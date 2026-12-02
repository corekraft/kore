import type { IssueInput } from "../plan/index.js";
import type { UnblockEdge, UnblockInput } from "./unblock.js";

const HOT_FILE_LABEL = "edge:hot-file";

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
