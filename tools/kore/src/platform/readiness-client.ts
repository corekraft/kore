import type { Runner } from "../runtime/index.js";
import { pollUntil } from "./readiness-poll.js";

const CLIENT = "client.openidclient.keycloak.m.crossplane.io/backstage";
const NOT_FOUND = /NotFound|not found/i;
const NOT_DECLARED =
  "client backstage does not exist in namespace backstage; the platform-backstage chart declares it while platform-portal is on";
const READY_TEMPLATE =
  '{{range .status.conditions}}{{if and (eq .type "Ready") (eq .status "True")}}ready{{end}}{{end}}';

export interface ClientContext {
  runner: Runner;
  base: string[];
}

export interface ClientCheck {
  condition: string;
  run: (timeout: string) => Promise<void>;
}

export function clientCheck(
  context: ClientContext,
  resource: string,
): ClientCheck | undefined {
  if (resource !== CLIENT) {
    return undefined;
  }
  return {
    condition: "Ready, with the client registered in the platform realm",
    run: (timeout) => pollUntil(timeout, () => notReadyReason(context)),
  };
}

async function readOrDeclared(
  { runner, base }: ClientContext,
  output: string,
): Promise<string | undefined> {
  try {
    const result = await runner.run(
      "kubectl",
      [...base, "get", CLIENT, "--output", output],
      { capture: true },
    );
    return result.stdout.trim();
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return undefined;
    }
    throw error;
  }
}

async function notReadyReason(
  context: ClientContext,
): Promise<string | undefined> {
  const ready = await readOrDeclared(context, `go-template=${READY_TEMPLATE}`);
  if (ready === undefined) {
    return NOT_DECLARED;
  }
  if (ready === "ready") {
    return undefined;
  }
  const message = readyMessage((await readOrDeclared(context, "json")) ?? "{}");
  if (message === undefined) {
    return "client backstage has no Ready condition yet";
  }
  return `client backstage is not Ready: ${message || "no reason given"}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readyMessage(json: string): string | undefined {
  const item: unknown = JSON.parse(json);
  const status = isRecord(item) ? item["status"] : undefined;
  const conditions = isRecord(status) ? status["conditions"] : undefined;
  if (!Array.isArray(conditions)) {
    return undefined;
  }
  const ready: unknown = conditions.find(
    (candidate: unknown) =>
      isRecord(candidate) && candidate["type"] === "Ready",
  );
  if (!isRecord(ready)) {
    return undefined;
  }
  return typeof ready["message"] === "string" ? ready["message"] : "";
}
