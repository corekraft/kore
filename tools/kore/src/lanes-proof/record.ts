import type { Runner } from "../runtime/index.js";
import { lanesProofToken } from "./up.js";

const lanesUrl = "http://127.0.0.1:18080";
const identityUrl = "http://127.0.0.1:18081";
const issuer = "http://identity:8081";
const example =
  '[{"user":"inside-user","scopes":"read","method":"GET","path":"/wayfinder"}]';
const tokenPattern = /eyJ[\w-]*\.[\w-]*\.[\w-]*/g;

export interface RecordedCall {
  user: string;
  scopes: string;
  method: string;
  path: string;
}

const fields = ["user", "scopes", "method", "path"] as const;

function requireField(
  call: Record<string, unknown>,
  name: string,
  index: number,
): string {
  const value = call[name];
  if (typeof value !== "string" || value === "") {
    throw new Error(
      `Call ${index + 1} has no text in the field \`${name}\`. Each call needs the fields user, scopes, method and path, for example ${example}.`,
    );
  }
  return value;
}

export function parseCalls(text: string | undefined): RecordedCall[] {
  if (text === undefined || text.trim() === "") {
    throw new Error(
      `No calls were given. Run \`kore lanes-proof record --calls '${example}'\` with a JSON list of the calls to record.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `--calls is not JSON: ${cause}. Pass a JSON list such as ${example}.`,
    );
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(
      `--calls holds no call. Pass a JSON list with at least one call, such as ${example}.`,
    );
  }
  return parsed.map((entry: unknown, index) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new Error(
        `Call ${index + 1} is not a JSON object. Each call is an object such as ${example}.`,
      );
    }
    const call = entry as Record<string, unknown>;
    const [user, scopes, method, path] = fields.map((name) =>
      requireField(call, name, index),
    ) as [string, string, string, string];
    return { user, scopes, method, path };
  });
}

function redact(text: string, tokens: string[]): string {
  const replaced = tokens.reduce(
    (current, token) => current.split(token).join("<token>"),
    text,
  );
  return replaced.replace(tokenPattern, "<token>");
}

async function answerOf(runner: Runner, call: RecordedCall, token: string) {
  const url = `${lanesUrl}${call.path}`;
  try {
    const answered = await runner.run("curl", [
      "--silent",
      "--show-error",
      "--request",
      call.method,
      "--header",
      `Authorization: Bearer ${token}`,
      "--write-out",
      "\n%{http_code}",
      url,
    ]);
    const cut = answered.stdout.lastIndexOf("\n");
    return {
      body: cut < 0 ? "" : answered.stdout.slice(0, cut).trimEnd(),
      status: answered.stdout.slice(cut + 1),
    };
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Lanes did not answer at ${url}: ${cause}. Run \`kore lanes-proof up\` first, then run this command again.`,
    );
  }
}

export async function lanesProofRecord({
  root,
  runner,
  calls,
}: {
  root: string;
  runner: Runner;
  calls: RecordedCall[];
}): Promise<string> {
  const commit = (
    await runner.run("git", ["rev-parse", "HEAD"], { cwd: root })
  ).stdout.trim();
  const tokens: string[] = [];
  const sections: string[] = [];
  for (const [index, call] of calls.entries()) {
    const token = await lanesProofToken({
      runner,
      scopes: call.scopes,
      user: call.user,
    });
    tokens.push(token);
    const answer = await answerOf(runner, call, token);
    sections.push(
      [
        `### Call ${index + 1}: \`${call.user}\``,
        "",
        `Request: \`${call.method} ${lanesUrl}${call.path}\`, with \`Authorization: Bearer <token>\`.`,
        `Answer: \`${answer.status}\``,
        "",
        "```",
        answer.body,
        "```",
      ].join("\n"),
    );
  }
  const users = calls.map(
    (call) => `- \`${call.user}\` holds the scopes \`${call.scopes}\`.`,
  );
  const text = [
    "# Lanes proof record",
    "",
    `Commit: \`${commit}\``,
    `Environment: Docker Compose project \`lanes-proof\`, with Lanes at \`${lanesUrl}\`.`,
    `Mock: identity mock at \`${identityUrl}\`, issuer \`${issuer}\`, which issues the token of each user below.`,
    "",
    "## Users",
    "",
    ...users,
    "",
    "## Calls",
    "",
    sections.join("\n\n"),
    "",
  ].join("\n");
  return redact(text, tokens);
}

export async function lanesProofRecordCommand(input: {
  repository: { root: string };
  runner: Runner;
  parsed?: { flags: Map<string, string | boolean> };
}): Promise<number> {
  const flag = input.parsed?.flags.get("calls");
  const calls = parseCalls(typeof flag === "string" ? flag : undefined);
  const text = await lanesProofRecord({
    root: input.repository.root,
    runner: input.runner,
    calls,
  });
  process.stdout.write(text);
  return 0;
}
