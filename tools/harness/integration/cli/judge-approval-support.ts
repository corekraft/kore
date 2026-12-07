export const judgeApproval = (commit: string) => ({
  author: { login: "kore-judge" },
  state: "APPROVED",
  body: "sender: judge kore-judge (judge approve)",
  commit: { oid: commit },
  submittedAt: "2025-12-30T00:00:00Z",
});
