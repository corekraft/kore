import { flagPath, type FlagAppWrite } from "./flag-app-client.js";

const RETRY_USAGE =
  "Run `harness flag app retry --app <app> --flag <flag> --reason <reason> --base-revision <revision>`.";

export interface RetryBody {
  reason: string;
  base_revision: number;
}

export type RetryCall =
  { route: FlagAppWrite; body: RetryBody } | { problem: string };

export function retryCallOf(
  read: (key: string) => string | undefined,
): RetryCall {
  const app = read("app");
  if (app === undefined) {
    return { problem: problemOf("app") };
  }
  const flag = read("flag");
  if (flag === undefined) {
    return { problem: problemOf("flag") };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { problem: problemOf("reason") };
  }
  const baseRevision = read("base-revision");
  if (baseRevision === undefined) {
    return { problem: problemOf("base-revision") };
  }
  if (!isWholeNumber(baseRevision)) {
    return {
      problem: `--base-revision must be a whole number, such as 7. ${RETRY_USAGE}`,
    };
  }
  return {
    route: { method: "POST", path: `${flagPath(app, flag)}/retry` },
    body: { reason, base_revision: Number(baseRevision) },
  };
}

function isWholeNumber(value: string): boolean {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}

function problemOf(name: string): string {
  return `Missing --${name}. ${RETRY_USAGE}`;
}
