import type { AppCommit, AppSource } from "./app-source.js";

export const CORRECTED_SHA = "4f7efd2d61038ea135003b6fe5120ad3eabd7430";
export const OTHER_SHA = "a".repeat(40);
export const TICKET = "https://github.com/corekraft/kore/issues/9275";

const flagOf = (name: string) => ({
  name,
  default: false,
  owner: "checkout-team",
  safetyPattern: "feature-flagged",
  expiry: "2027-06-30",
  rollout: { kind: "flag", criteria: ["errors-low"], soakHours: 4 },
});
const flagsWith = (names: string[]) =>
  JSON.stringify({ service: "leads", flags: names.map(flagOf) });

function commitAt(
  sha: string,
  subject: string,
  pattern: string,
  changedPaths: string[],
  flags: { before: string[]; after: string[] },
): AppCommit {
  return {
    sha,
    message: `${subject}\n\nSafety-pattern: ${pattern}\n`,
    changedPaths,
    flagsText: flagsWith(flags.after),
    parentFlagsText: flagsWith(flags.before),
  };
}

export const credentialFilter = (
  sha: string,
  pattern: string,
  paths = ["src/filter.ts"],
) =>
  commitAt(sha, "feat: add the credential filter", pattern, paths, {
    before: [],
    after: ["leads.credential-filter"],
  });

export const plain = commitAt(
  "b".repeat(40),
  "fix: tidy the form",
  "feature-flagged",
  ["src/app.ts"],
  {
    before: ["leads.credential-filter"],
    after: ["leads.credential-filter"],
  },
);

export function sourceOf(
  commits: AppCommit[],
  head: { sha: string; message: string; flags: string[] },
): AppSource {
  return {
    flagsText: async () => flagsWith(head.flags),
    baseFlagsText: async () => flagsWith([]),
    trackedPaths: async () => ["flags.yaml", "src/app.ts"],
    changedPaths: async () => ["src/app.ts", "flags.yaml"],
    changes: async () => [],
    headText: async () => "",
    headMessage: async () => head.message,
    headSha: async () => head.sha,
    commits: async () => commits,
  };
}
