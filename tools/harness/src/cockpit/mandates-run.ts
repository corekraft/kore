import type { FileSystem } from "../runtime/index.js";
import type { Fetch } from "./ingest.js";
import { githubMandateSourceOf } from "./mandate-github.js";
import { mandatesOf, type MandateRow } from "./mandates.js";

export const MANDATES_FLAG = "kore-cockpit-mandates";

const RELEASE_RECORD =
  "infra/environments/nonprod/services/undercurrent.release.json";
const COMMIT = /^[0-9a-f]{40}$/u;

export interface MandatesRunInput {
  fs: FileSystem;
  root: string;
  environment: string;
  observedAt: string;
  env: Readonly<Record<string, string | undefined>>;
  fetch: Fetch;
  stderr?: (text: string) => void;
}

export async function mandatesRunOf(
  input: MandatesRunInput,
): Promise<MandateRow[] | undefined> {
  if (!(await flagIsOn(input))) {
    return undefined;
  }
  const stderr = input.stderr ?? (() => undefined);
  return mandatesOf({
    source: githubMandateSourceOf({
      token: input.env.GITHUB_TOKEN,
      fetch: input.fetch,
      warn: (line) => stderr(`${line}\n`),
    }),
    observedAt: input.observedAt,
    releaseCommit: await releaseCommitOf(input.fs, input.root),
  });
}

async function flagIsOn(input: MandatesRunInput): Promise<boolean> {
  const overlay = input.environment.replace(/^kore-/u, "");
  const path = `${input.root}/infra/environments/${overlay}/environment.yaml`;
  let text: string;
  try {
    text = await input.fs.readFile(path);
  } catch (error) {
    if (isMissing(error)) {
      return false;
    }
    throw error;
  }
  return featureOf(text, MANDATES_FLAG, path) === true;
}

function featureOf(text: string, name: string, path: string): unknown {
  let parsed: { features?: Record<string, unknown> } | null;
  try {
    parsed = JSON.parse(text) as { features?: Record<string, unknown> } | null;
  } catch {
    throw new Error(
      `${path} is not valid JSON, so the flag ${name} cannot be read. Repair the JSON in ${path}, then run the command again.`,
    );
  }
  return parsed?.features?.[name];
}

async function releaseCommitOf(
  fs: FileSystem,
  root: string,
): Promise<string | null> {
  const path = `${root}/${RELEASE_RECORD}`;
  let text: string;
  try {
    text = await fs.readFile(path);
  } catch (error) {
    if (isMissing(error)) {
      return null;
    }
    throw error;
  }
  let record: { spec?: { commit?: unknown } } | null;
  try {
    record = JSON.parse(text) as { spec?: { commit?: unknown } } | null;
  } catch {
    throw new Error(
      `${path} is not valid JSON, so the release commit cannot be read. Repair the JSON in ${path}, then run the command again.`,
    );
  }
  const commit = record?.spec?.commit;
  return typeof commit === "string" && COMMIT.test(commit) ? commit : null;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
