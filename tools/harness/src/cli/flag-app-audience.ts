import { flagPath, type FlagAppWrite } from "./flag-app-client.js";

const AUDIENCE_USAGE =
  "Run `harness flag app audience --app <app> --flag <flag> --ends-at <time> --reason <reason> --base-revision <revision>` and pipe the raw sign-in subject on stdin.";

export interface AudienceBody {
  user: string;
  ends_at: string;
  reason: string;
  base_revision: number;
}

export type AudienceCall =
  { route: FlagAppWrite; body: AudienceBody } | { problem: string };

export function audienceCallOf(
  read: (key: string) => string | undefined,
  subject: string,
): AudienceCall {
  if (subject === "") {
    return {
      problem:
        "No sign-in subject on stdin. Pipe the raw sign-in subject into the command, then run it again.",
    };
  }
  const app = read("app");
  if (app === undefined) {
    return { problem: problemOf("app") };
  }
  const flag = read("flag");
  if (flag === undefined) {
    return { problem: problemOf("flag") };
  }
  const endsAt = read("ends-at");
  if (endsAt === undefined) {
    return { problem: problemOf("ends-at") };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { problem: problemOf("reason") };
  }
  const revision = read("base-revision");
  if (revision === undefined) {
    return { problem: problemOf("base-revision") };
  }
  if (!/^\d+$/.test(revision)) {
    return {
      problem: `--base-revision must be a whole number, such as 7. ${AUDIENCE_USAGE}`,
    };
  }
  return {
    route: {
      method: "PUT",
      path: `${flagPath(app, flag)}/audience`,
    },
    body: {
      user: subject,
      ends_at: endsAt,
      reason,
      base_revision: Number(revision),
    },
  };
}

export function subjectRefOf(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return undefined;
  }
  const ref = (body as Record<string, unknown>)["subject_ref"];
  return typeof ref === "string" && ref !== "" ? ref : undefined;
}

function problemOf(name: string): string {
  return `Missing --${name}. ${AUDIENCE_USAGE}`;
}
