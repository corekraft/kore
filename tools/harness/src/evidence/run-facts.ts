export interface RunFacts {
  link: string;
  startedFromMain: boolean;
}

export function actionsRunOf(
  env: Readonly<Record<string, string | undefined>>,
): RunFacts | undefined {
  const server = env["GITHUB_SERVER_URL"]?.replace(/\/+$/, "");
  const repo = env["GITHUB_REPOSITORY"];
  const id = env["GITHUB_RUN_ID"];
  if (!server || !repo || !id) {
    return undefined;
  }
  const attempt = env["GITHUB_RUN_ATTEMPT"];
  const base = `${server}/${repo}/actions/runs/${id}`;
  const link =
    attempt !== undefined && attempt !== "" && attempt !== "1"
      ? `${base}/attempts/${attempt}`
      : base;
  const ref =
    env["GITHUB_WORKFLOW_REF"]?.split("@").at(-1) ??
    env["GITHUB_REF"] ??
    env["GITHUB_REF_NAME"];
  return {
    link,
    startedFromMain: ref === "refs/heads/main",
  };
}
