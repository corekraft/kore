export const FULL_WORKFLOW = "full.yml";
export const FULL_JOB = "full";
const FULL_RUNS = 100;

export const fullRunListArgs = (repo: string): string[] => [
  "run",
  "list",
  "--repo",
  repo,
  "--workflow",
  FULL_WORKFLOW,
  "--event",
  "workflow_dispatch",
  "--limit",
  String(FULL_RUNS),
  "--json",
  "databaseId,headSha,status,url",
];

export const dispatchedMainRunListArgs = (repo: string): string[] => [
  "run",
  "list",
  "--repo",
  repo,
  "--workflow",
  FULL_WORKFLOW,
  "--branch",
  "main",
  "--event",
  "workflow_dispatch",
  "--limit",
  String(FULL_RUNS),
  "--json",
  "databaseId,headSha,status,conclusion",
];

export const viewArgs = (repo: string, run: number): string[] => [
  "run",
  "view",
  String(run),
  "--repo",
  repo,
  "--json",
  "status,jobs,url",
];

export const ghCause = (stderr: string): string =>
  stderr.trim() || "gh printed no error text";

export const typed = (args: string[]): string => `\`gh ${args.join(" ")}\``;

export const rerun = (pr: number) => `then rerun \`harness pr check ${pr}\`.`;
