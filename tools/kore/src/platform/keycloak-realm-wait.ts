import {
  featureEnabled,
  gatewayEntryPort,
  keycloakHostname,
  keycloakRealmWaitFlag,
} from "../config/index.js";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { ReadinessTimeout, pollUntil } from "./readiness-poll.js";

const NAMESPACE = "keycloak";
const BOUND = "5m";
const DISCOVERY_PATH = "/realms/platform/.well-known/openid-configuration";
const RESTARTING =
  /ServiceUnavailable|no endpoints available|connection refused|connection reset|Empty reply|Recv failure|SSL_connect|\(503\)|\(502\)|BadGateway|Timeout|timed out/i;

export const SETTLED_READS = 3;

interface StatefulSetState {
  metadata?: { generation?: number };
  spec?: { replicas?: number };
  status?: {
    observedGeneration?: number;
    replicas?: number;
    readyReplicas?: number;
    updatedReplicas?: number;
    currentRevision?: string;
    updateRevision?: string;
  };
}

interface KeycloakState {
  status?: { conditions?: { type?: string; status?: string }[] };
}

function parse<T>(stdout: string, what: string): T {
  try {
    const parsed: T = JSON.parse(stdout);
    return parsed;
  } catch {
    throw new Error(`kubectl returned unreadable JSON for ${what}`);
  }
}

function statefulSetRolling(state: StatefulSetState): string | undefined {
  const replicas = state.spec?.replicas ?? 1;
  const status = state.status ?? {};
  const updated = status.updatedReplicas ?? 0;
  const ready = status.readyReplicas ?? 0;
  if ((status.observedGeneration ?? 0) < (state.metadata?.generation ?? 0)) {
    return "the keycloak StatefulSet has not yet observed its latest spec";
  }
  const counts = [updated, ready, status.replicas ?? 0];
  if (
    counts.some((count) => count !== replicas) ||
    status.currentRevision !== status.updateRevision
  ) {
    return `the keycloak StatefulSet is still rolling out: ${updated} updated and ${ready} ready of ${replicas} replicas, revision ${status.currentRevision ?? "none"} to ${status.updateRevision ?? "none"}`;
  }
  return undefined;
}

function keycloakNotReady(state: KeycloakState): string | undefined {
  const conditions = state.status?.conditions ?? [];
  const isTrue = (type: string): boolean =>
    conditions.some((c) => c.type === type && c.status === "True");
  if (!isTrue("Ready")) {
    return "the Keycloak resource is not Ready yet";
  }
  if (isTrue("RollingUpdate")) {
    return "the Keycloak resource reports RollingUpdate";
  }
  return undefined;
}

async function gatewayDiscovery(
  runner: Runner,
  host: string,
): Promise<string | undefined> {
  const { stdout } = await runner.run(
    "curl",
    [
      "--silent",
      "--show-error",
      "--insecure",
      "--max-time",
      "10",
      "--resolve",
      `${host}:${gatewayEntryPort}:127.0.0.1`,
      "--write-out",
      "\n%{http_code}",
      `https://${host}${DISCOVERY_PATH}`,
    ],
    { capture: true },
  );
  const separator = stdout.lastIndexOf("\n");
  const body = stdout.slice(0, separator);
  const status = stdout.slice(separator + 1);
  if (status !== "200") {
    return `the gateway answered the OIDC discovery with HTTP ${status}: ${body.trim()}`;
  }
  return body.includes('"issuer"')
    ? undefined
    : "the discovery reply carried no issuer";
}

async function readNotSettled(
  read: (args: string[]) => Promise<string>,
  discovery: () => Promise<string | undefined>,
): Promise<string | undefined> {
  const namespaced = ["--namespace", NAMESPACE, "get"];
  const rolling = statefulSetRolling(
    parse<StatefulSetState>(
      await read([
        ...namespaced,
        "statefulset",
        "keycloak",
        "--output",
        "json",
      ]),
      "the keycloak StatefulSet",
    ),
  );
  if (rolling !== undefined) {
    return rolling;
  }
  const notReady = keycloakNotReady(
    parse<KeycloakState>(
      await read([...namespaced, "keycloak", "keycloak", "--output", "json"]),
      "the Keycloak resource",
    ),
  );
  if (notReady !== undefined) {
    return notReady;
  }
  return discovery();
}

export async function waitForKeycloakRealm(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!featureEnabled(repository.environment, keycloakRealmWaitFlag)) {
    return;
  }
  const environment = repository.environment.name;
  if (environment !== "local") {
    throw new Error(
      `${keycloakRealmWaitFlag} reads the Keycloak gateway on 127.0.0.1, which only the local environment has, but this environment is "${environment}". Turn ${keycloakRealmWaitFlag} off in the "${environment}" overlay.`,
    );
  }
  const context = repository.environment.kubeContext;
  const read = async (args: string[]): Promise<string> =>
    (
      await runner.run("kubectl", ["--context", context, ...args], {
        capture: true,
      })
    ).stdout;
  const host = keycloakHostname(repository.environment);
  const notSettled = (): Promise<string | undefined> =>
    readNotSettled(read, () => gatewayDiscovery(runner, host));
  let clean = 0;
  try {
    await pollUntil(BOUND, async () => {
      let reason: string | undefined;
      try {
        reason = await notSettled();
      } catch (error) {
        if (!RESTARTING.test(errorMessage(error))) {
          throw error;
        }
        reason = errorMessage(error);
      }
      clean = reason === undefined ? clean + 1 : 0;
      return (
        reason ??
        (clean < SETTLED_READS
          ? `${clean} of ${SETTLED_READS} consecutive clean reads`
          : undefined)
      );
    });
  } catch (error) {
    if (!(error instanceof ReadinessTimeout)) {
      throw error;
    }
    throw new Error(
      `the Keycloak rollout did not settle and the realm platform did not answer OIDC discovery through the gateway ${SETTLED_READS} times in a row within ${BOUND}: ${error.message}. The portal's sign-in proxy exits when discovery fails and Kubernetes backs its restart off, so the portal was not rolled out. Check kubectl --context ${context} --namespace ${NAMESPACE} get pods and kubectl --context ${context} --namespace ${NAMESPACE} get statefulset,keycloak, then the keycloak-0 logs.`,
    );
  }
}
