import type { Runner } from "../runtime/index.js";
import { pollUntil } from "./readiness-poll.js";

const ORGANIZATION = "organization.platform.kore.dev/platform";
const NOT_FOUND = /NotFound|not found/i;
const NOT_DECLARED =
  "organization platform does not exist in this cluster; platform-keycloak creates it while platform-portal is on";
const READY_TEMPLATE =
  '{{range .status.conditions}}{{if and (eq .type "Ready") (eq .status "True")}}ready{{end}}{{end}}';

export interface OrganizationCheck {
  condition: string;
  run: (timeout: string) => Promise<void>;
}

export interface OrganizationContext {
  runner: Runner;
  base: string[];
}

export function organizationCheck(
  context: OrganizationContext,
  resource: string,
): OrganizationCheck | undefined {
  if (resource !== ORGANIZATION) {
    return undefined;
  }
  return {
    condition: "Ready, with the platform realm composed",
    run: (timeout) => pollUntil(timeout, () => notReadyReason(context)),
  };
}

async function readOrDeclared(
  { runner, base }: OrganizationContext,
  output: string,
): Promise<string | undefined> {
  try {
    const result = await runner.run(
      "kubectl",
      [...base, "get", ORGANIZATION, "--output", output],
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
  context: OrganizationContext,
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
    return "organization platform has no Ready condition yet";
  }
  return `organization platform is not Ready: ${message || "no reason given"}`;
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
