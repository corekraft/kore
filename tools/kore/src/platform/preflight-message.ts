export interface MissingPrerequisite {
  name: string;
  problem: string;
  fix: string;
}

const SCHEME_URL = /https?:\/\/\S+?(?=:\s|\s|$)/g;

const BARE_ADDRESS =
  /\[[0-9a-f:]+\](?::\d+)?|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b|\b[a-z0-9-]+(?:\.[a-z0-9-]+)+:\d+\b/gi;

export function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const [first = ""] = text.split("\n");
  return first
    .replace(SCHEME_URL, "the API server")
    .replace(BARE_ADDRESS, "the address");
}

export function renderMissing(
  environment: string,
  missing: readonly MissingPrerequisite[],
): string {
  const count =
    missing.length === 1
      ? "1 prerequisite is"
      : `${missing.length} prerequisites are`;
  const lines = missing.map(
    ({ name, problem, fix }) => `- ${name}: ${problem}. Fix: ${fix}`,
  );
  return [
    `kore platform up --environment ${environment} stopped before any change: ${count} missing.`,
    ...lines,
  ].join("\n");
}
