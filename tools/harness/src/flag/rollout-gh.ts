import type { Runner } from "../runtime/index.js";
import type { RolloutComment, RolloutGh } from "./notice-mirror.js";

type Verb = "view" | "comment";

function failed(verb: Verb, ticket: number, stderr: string): Error {
  return new Error(
    `gh issue ${verb} failed for ticket #${ticket}: ${stderr.trim()}. Check gh auth status, then run the command again.`,
  );
}

function unreadable(ticket: number): Error {
  return new Error(
    `gh returned unreadable comments for ticket #${ticket}. Run the command again.`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

function commentOf(row: unknown, ticket: number): RolloutComment {
  if (
    !isRecord(row) ||
    typeof row["url"] !== "string" ||
    typeof row["body"] !== "string"
  ) {
    throw unreadable(ticket);
  }
  return { url: row["url"], body: row["body"] };
}

function commentsOf(stdout: string, ticket: number): RolloutComment[] {
  const parsed = parseJson(stdout);
  if (!isRecord(parsed) || !Array.isArray(parsed["comments"])) {
    throw unreadable(ticket);
  }
  const rows: unknown[] = parsed["comments"];
  return rows.map((row) => commentOf(row, ticket));
}

export function rolloutGhOf(
  runner: Pick<Runner, "run">,
  repo: string,
): RolloutGh {
  return {
    async listComments(ticket) {
      const done = await runner.run("gh", [
        "issue",
        "view",
        String(ticket),
        "--repo",
        repo,
        "--json",
        "comments",
      ]);
      if (done.code !== 0) {
        throw failed("view", ticket, done.stderr);
      }
      return commentsOf(done.stdout, ticket);
    },
    async createComment(ticket, body) {
      const done = await runner.run(
        "gh",
        [
          "issue",
          "comment",
          String(ticket),
          "--repo",
          repo,
          "--body-file",
          "-",
        ],
        { input: body },
      );
      if (done.code !== 0) {
        throw failed("comment", ticket, done.stderr);
      }
      return { url: done.stdout.trim(), body };
    },
  };
}
