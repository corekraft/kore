import type { Runner } from "../runtime/index.js";
import { GraphReadError, record, unreadable } from "./graph-read-shared.js";

export interface Reader {
  readonly runner: Runner;
  readonly repo: string;
  readonly owner: string;
  readonly name: string;
}

export interface Answer {
  readonly data: Record<string, unknown> | undefined;
  readonly errors: readonly unknown[];
}

export async function send(
  reader: Reader,
  query: string,
  variables: Readonly<Record<string, string>>,
  what: string,
): Promise<Answer> {
  const done = await reader.runner.run("gh", [
    "api",
    "graphql",
    "-f",
    `query=${query}`,
    "-f",
    `owner=${reader.owner}`,
    "-f",
    `name=${reader.name}`,
    ...Object.entries(variables).flatMap(([key, value]) => [
      "-f",
      `${key}=${value}`,
    ]),
  ]);
  const body = parseObject(done.stdout);
  const raw = body?.["errors"];
  const errors: readonly unknown[] = Array.isArray(raw) ? raw : [];
  if (
    errors.some(isRateLimit) ||
    (done.code !== 0 && /rate limit|HTTP 429/i.test(done.stderr))
  ) {
    throw rateLimited();
  }
  if (errors.length === 0 && done.code !== 0) {
    throw new GraphReadError(
      `gh could not read ${what}: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`, then rerun.`,
    );
  }
  if (body === undefined) {
    throw unreadable(what);
  }
  return { data: record(body["data"]), errors };
}

export function clean(answer: Answer, what: string): Record<string, unknown> {
  if (answer.errors.length > 0) {
    const messages = answer.errors.map(messageOf);
    throw new GraphReadError(
      `gh could not read ${what}: ${messages.join("; ")}. Check \`gh auth status\`, then rerun.`,
    );
  }
  if (answer.data === undefined) {
    throw unreadable(what);
  }
  return answer.data;
}

function messageOf(error: unknown): string {
  const message = record(error)?.["message"];
  return typeof message === "string" ? message : "an unnamed error";
}

function isRateLimit(error: unknown): boolean {
  const fields = record(error);
  return (
    fields?.["type"] === "RATE_LIMITED" || /rate limit/i.test(messageOf(error))
  );
}

function rateLimited(): GraphReadError {
  return new GraphReadError(
    "GitHub's API rate limit is used up, so the graph cannot be read yet. Wait for it to reset (`gh api rate_limit` shows when), then rerun.",
  );
}

function parseObject(text: string): Record<string, unknown> | undefined {
  try {
    return record(JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}
