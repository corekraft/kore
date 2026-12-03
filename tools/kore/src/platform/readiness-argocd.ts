import {
  enabledComponents,
  signinAwaitsPortal,
  type Repository,
} from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import { pollUntil } from "./readiness-poll.js";

export const platformKeycloakRelease = "kore-platform-keycloak";

export function signinDeferred(repository: Repository): boolean {
  return (
    signinAwaitsPortal(repository.environment) &&
    enabledComponents(repository).some(
      ({ name }) => name === platformKeycloakRelease,
    )
  );
}

export const APPLICATIONS = "applications.argoproj.io";

export const SERVICE_LABEL = "platform.kore.dev/service";

export type ApplicationScope = "all" | "platform" | "service";

export interface ArgocdContext {
  repository: Repository;
  runner: Runner;
  base: string[];
}

interface Application {
  metadata: { name: string; labels?: Record<string, string> };
  status?: {
    sync?: { status?: string };
    health?: { status?: string; message?: string };
    conditions?: { message?: string }[];
    operationState?: { message?: string };
  };
}

function kubectlArgocd(context: string): string {
  return `kubectl --context ${context} -n argocd`;
}

function inScope({ metadata }: Application, scope: ApplicationScope): boolean {
  if (scope === "all") {
    return true;
  }
  const labelled = metadata.labels?.[SERVICE_LABEL] !== undefined;
  return labelled === (scope === "service");
}

function problem(
  { metadata, status }: Application,
  context: string,
): string | undefined {
  const sync = status?.sync?.status ?? "Unknown";
  const health = status?.health?.status ?? "Unknown";
  if (sync === "Synced" && health === "Healthy") {
    return undefined;
  }
  const cause = [
    status?.health?.message,
    status?.operationState?.message,
    ...(status?.conditions ?? []).map(({ message }) => message),
  ].find((message) => message);
  const fix = `run ${kubectlArgocd(context)} describe application ${metadata.name}`;
  return `Application ${metadata.name} is ${sync} and ${health}${cause ? `: ${cause}` : ""}; ${fix}`;
}

function named(item: Application | null): boolean {
  return typeof item?.metadata?.name === "string";
}

function applicationItems(stdout: string): Application[] | undefined {
  try {
    const parsed = JSON.parse(stdout) as { items?: Application[] } | null;
    const items = parsed?.items;
    return Array.isArray(items) && items.every(named) ? items : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

const STDOUT_BUFFER_FULL = /write \/dev\/stdout: no buffer space available/;

const RETRY_READS = 2;

async function readApplications(
  { repository, runner, base }: ArgocdContext,
  resource: string,
): Promise<string> {
  const args = [...base, "get", resource, "--output", "json"];
  let reads = 0;
  while (true) {
    reads += 1;
    try {
      return (await runner.run("kubectl", args, { capture: true })).stdout;
    } catch (error) {
      if (!isStdoutBufferFull(error)) {
        throw error;
      }
      if (reads > RETRY_READS) {
        const { kubeContext } = repository.environment;
        throw new Error(
          `${error.message}; ${reads} reads failed the same way, so Application health is unknown; run ${kubectlArgocd(kubeContext)} get ${resource}`,
          { cause: error },
        );
      }
    }
  }
}

function isStdoutBufferFull(error: unknown): error is CommandError {
  return (
    error instanceof CommandError &&
    !(error instanceof CommandTimeoutError) &&
    STDOUT_BUFFER_FULL.test(error.result.stderr)
  );
}

async function applicationsProblem(
  context: ArgocdContext,
  resource: string,
  scope: ApplicationScope,
): Promise<string | undefined> {
  const { repository } = context;
  const items = applicationItems(await readApplications(context, resource));
  if (items === undefined) {
    const { kubeContext } = repository.environment;
    return `kubectl get ${resource} returned output that is not a JSON Application list, so Application health is unknown; run ${kubectlArgocd(kubeContext)} get ${resource}`;
  }
  const problems = items.flatMap((app) =>
    inScope(app, scope)
      ? (problem(app, repository.environment.kubeContext) ?? [])
      : [],
  );
  return problems.length ? problems.join("; ") : undefined;
}

export function waitForApplications(
  context: ArgocdContext,
  timeout: string,
  scope: ApplicationScope = "all",
): Promise<void> {
  return pollUntil(timeout, () =>
    applicationsProblem(context, APPLICATIONS, scope),
  );
}

export function argocdApplicationsCheck(
  context: ArgocdContext,
  resource: string,
): { condition: string; run: (timeout: string) => Promise<void> } | undefined {
  if (resource !== APPLICATIONS) {
    return undefined;
  }
  const scope: ApplicationScope = signinDeferred(context.repository)
    ? "platform"
    : "all";
  return {
    condition: "every Application Synced and Healthy",
    run: (timeout) =>
      pollUntil(timeout, () => applicationsProblem(context, resource, scope)),
  };
}
