import type { Runner } from "../runtime/index.js";
import { lanesProofToken } from "./token.js";

const lanesUrl = "http://127.0.0.1:18080";
const identityUrl = "http://127.0.0.1:18081";
const example =
  '[{"user":"inside-user","scopes":"read","method":"GET","path":"/wayfinder"}]';
const tokenPattern = /eyJ[\w-]*\.[\w-]*\.[\w-]*/g;
const notReached = [7, 28, 52, 56];

interface RecordedCall {
  user: string;
  scopes: string;
  method: string;
  path: string;
}

export function parseCalls(text: unknown): RecordedCall[] {
  if (typeof text !== "string" || text.trim() === "") {
    throw new Error(
      `No calls were given. Run \`kore lanes-proof record --calls '${example}'\` with a JSON list of the calls to record.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `--calls is not JSON: ${(error as Error).message}. Pass a JSON list such as ${example}.`,
    );
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(
      `--calls holds no call. Pass a JSON list with at least one call, such as ${example}.`,
    );
  }
  return parsed.map((entry: unknown, index) => {
    const call = (entry ?? {}) as Record<string, unknown>;
    for (const name of ["user", "scopes", "method", "path"]) {
      if (typeof call[name] !== "string" || call[name] === "") {
        throw new Error(
          `Call ${index + 1} has no text in the field \`${name}\`. Each call needs the fields user, scopes, method and path, for example ${example}.`,
        );
      }
    }
    const { user, scopes, method, path } = call as unknown as RecordedCall;
    if (!path.startsWith("/")) {
      throw new Error(
        `Call ${index + 1} has the path \`${path}\`, but a path must start with /. Write \`/${path}\`, for example ${example}.`,
      );
    }
    return { user, scopes, method, path };
  });
}

function redact(text: string, tokens: string[]): string {
  const kept = tokens.reduce(
    (current, token) => current.split(token).join("<token>"),
    text,
  );
  return kept.replace(tokenPattern, "<token>");
}

async function answerOf(runner: Runner, call: RecordedCall, token: string) {
  const url = `${lanesUrl}${call.path}`;
  try {
    const answered = await runner.run("curl", [
      "--silent",
      "--show-error",
      "--max-time",
      "60",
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
    const raw = error instanceof Error ? error.message : String(error);
    const cause = redact(raw, [token]);
    const code = (error as { result?: { code: number } }).result?.code;
    if (code !== undefined && notReached.includes(code)) {
      throw new Error(
        `Lanes did not answer at ${url}: ${cause}. Run \`kore lanes-proof up\` first, then run this command again.`,
      );
    }
    if (code === 3) {
      throw new Error(
        `curl refused the call ${call.method} ${url}: ${cause}. Check the method and the path of this call in --calls, then run this command again.`,
      );
    }
    throw new Error(
      `The call ${call.method} ${url} failed: ${cause}. Correct the cause above, then run \`kore lanes-proof record\` again.`,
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
  const running = await runner.run("docker", [
    "ps",
    "--filter",
    "label=com.docker.compose.project=lanes-proof",
    "--format",
    "{{.Image}}",
  ]);
  if (!running.stdout.split("\n").includes(`kore-lanes-proof:${commit}`)) {
    throw new Error(
      `No Lanes image of commit ${commit} runs in the lanes-proof project. Run \`kore lanes-proof up\` at this checkout, then run this command again.`,
    );
  }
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
    `Mock: identity mock at \`${identityUrl}\`, issuer \`http://identity:8081\`, which issues the token of each user below.`,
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
  const calls = parseCalls(input.parsed?.flags.get("calls"));
  const text = await lanesProofRecord({
    root: input.repository.root,
    runner: input.runner,
    calls,
  });
  process.stdout.write(text);
  return 0;
}
