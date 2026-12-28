import type { PrView } from "./checks.js";

export const HEAD = "cccccccc33333333cccccccc33333333cccccccc";
export const LISTED = ["junners"];
export const comment = (body: string) => ({
  body,
  author: "junners",
  createdAt: "2026-12-01T10:00:00Z",
});
export const view = (...bodies: string[]): PrView => ({
  baseSha: "",
  body: "",
  comments: bodies.map(comment),
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});
export const verdict = (head: string, ...findings: string[]) =>
  [
    `principles-review: ${findings.length} violations (head ${head})`,
    ...findings.map((f) => `- ${f}`),
  ].join("\n");
