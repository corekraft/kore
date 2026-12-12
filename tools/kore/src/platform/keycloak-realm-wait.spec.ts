import { beforeEach, expect, test, vi } from "vitest";
import {
  featureEnabled,
  keycloakHostname,
  keycloakRealmWaitFlag,
} from "../config/index.js";
import { CommandError } from "../runtime/index.js";
import { SETTLED_READS, waitForKeycloakRealm } from "./keycloak-realm-wait.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { errorMessage } from "./probe.js";
import { ReadinessTimeout, pollUntil } from "./readiness-poll.js";

vi.mock("../config/index.js");
vi.mock("./probe.js");
vi.mock("./readiness-poll.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./readiness-poll.js")>()),
  pollUntil: vi.fn(),
}));

const repository = fakeRepository();
const gatewayHost = "keycloak.kore.localhost";
const gatewayDiscovery = `https://${gatewayHost}/realms/platform/.well-known/openid-configuration`;

const settledStatefulSet = JSON.stringify({
  metadata: { generation: 4 },
  spec: { replicas: 1 },
  status: {
    observedGeneration: 4,
    replicas: 1,
    readyReplicas: 1,
    updatedReplicas: 1,
    currentRevision: "keycloak-b",
    updateRevision: "keycloak-b",
  },
});
const readyKeycloak = JSON.stringify({
  status: { conditions: [{ type: "Ready", status: "True" }] },
});
const answering = '{"issuer":"https://k"}';

function gatewayReply(body: string, status = 200): string {
  return `${body}\n${status}`;
}

interface Cluster {
  statefulSet: string;
  keycloak: string;
  discovery: string;
  discoveryFailure?: CommandError;
}

function clusterRunner(cluster: Cluster) {
  return fakeRunner((command, args) => {
    if (command === "curl") {
      if (cluster.discoveryFailure !== undefined) {
        throw cluster.discoveryFailure;
      }
      return cluster.discovery;
    }
    if (args.includes("statefulset")) {
      return cluster.statefulSet;
    }
    return cluster.keycloak;
  });
}

function settled(): Cluster {
  return {
    statefulSet: settledStatefulSet,
    keycloak: readyKeycloak,
    discovery: gatewayReply(answering),
  };
}

function failure(stderr: string): CommandError {
  return new CommandError("kubectl", [], { stdout: "", stderr, code: 1 });
}

async function probeOnce(): Promise<string | undefined> {
  const probe = vi.mocked(pollUntil).mock.calls[0]![1];
  return probe();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(keycloakHostname).mockReturnValue(gatewayHost);
  vi.mocked(pollUntil).mockResolvedValue(undefined);
  vi.mocked(errorMessage).mockImplementation((error) =>
    error instanceof Error ? error.message : String(error),
  );
});

test("with platform-keycloak-realm-wait off nothing is read from the cluster", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner, run } = fakeRunner();
  await waitForKeycloakRealm(repository, runner);
  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    keycloakRealmWaitFlag,
  );
  expect(pollUntil).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("with the flag on the rollout is read in the configured context, bounded to five minutes, and the discovery is read through the gateway the proxy uses, never through the API server's Service proxy", async () => {
  const { runner, run } = clusterRunner(settled());
  await waitForKeycloakRealm(repository, runner);
  expect(pollUntil).toHaveBeenCalledWith("5m", expect.any(Function));
  await probeOnce();
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["--context", "k3d-kore-local", "--namespace"]),
    { capture: true },
  );
  expect(run).toHaveBeenCalledWith(
    "curl",
    expect.arrayContaining([
      "--max-time",
      "10",
      "--resolve",
      `${gatewayHost}:443:127.0.0.1`,
      gatewayDiscovery,
    ]),
    { capture: true },
  );
  expect(run).not.toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["--raw"]),
    expect.anything(),
  );
});

test(`one clean read is not ready: the wait passes only after ${SETTLED_READS} in a row`, async () => {
  const { runner } = clusterRunner(settled());
  await waitForKeycloakRealm(repository, runner);
  const probe = vi.mocked(pollUntil).mock.calls[0]![1];
  const reads: (string | undefined)[] = [];
  for (let read = 0; read < SETTLED_READS; read += 1) {
    reads.push(await probe());
  }
  expect(reads.slice(0, -1).every((reason) => reason !== undefined)).toBe(true);
  expect(reads.at(-1)).toBeUndefined();
});

test("a rollout that is incomplete never passes, however often discovery answers", async () => {
  const cluster = settled();
  cluster.statefulSet = JSON.stringify({
    ...JSON.parse(settledStatefulSet),
    status: {
      observedGeneration: 4,
      replicas: 1,
      readyReplicas: 0,
      updatedReplicas: 1,
      currentRevision: "keycloak-a",
      updateRevision: "keycloak-b",
    },
  });
  const { runner, run } = clusterRunner(cluster);
  await waitForKeycloakRealm(repository, runner);
  const probe = vi.mocked(pollUntil).mock.calls[0]![1];
  for (let read = 0; read < SETTLED_READS + 2; read += 1) {
    expect(await probe()).toMatch(/StatefulSet is still rolling out/);
  }
  expect(run).not.toHaveBeenCalledWith(
    "curl",
    expect.anything(),
    expect.anything(),
  );
});

test("a StatefulSet that has not observed its latest spec is not settled", async () => {
  const cluster = settled();
  cluster.statefulSet = JSON.stringify({
    ...JSON.parse(settledStatefulSet),
    metadata: { generation: 5 },
  });
  await waitForKeycloakRealm(repository, clusterRunner(cluster).runner);
  expect(await probeOnce()).toMatch(/not yet observed/);
});

test.each([
  ["no conditions", { status: {} }, /not Ready/],
  [
    "Ready false",
    { status: { conditions: [{ type: "Ready", status: "False" }] } },
    /not Ready/,
  ],
  [
    "a RollingUpdate in progress",
    {
      status: {
        conditions: [
          { type: "Ready", status: "True" },
          { type: "RollingUpdate", status: "True" },
        ],
      },
    },
    /RollingUpdate/,
  ],
])(
  "a Keycloak resource with %s is not settled",
  async (_name, keycloak, expected) => {
    const cluster = settled();
    cluster.keycloak = JSON.stringify(keycloak);
    await waitForKeycloakRealm(repository, clusterRunner(cluster).runner);
    expect(await probeOnce()).toMatch(expected);
  },
);

test.each([
  [
    "a gateway that answers 503 with no backends",
    gatewayReply("no backends available", 503),
    /HTTP 503: no backends available/,
  ],
  ["a reply without an issuer", gatewayReply(""), /no issuer/],
])("%s is not settled", async (_name, reply, expected) => {
  const cluster = settled();
  cluster.discovery = reply;
  await waitForKeycloakRealm(repository, clusterRunner(cluster).runner);
  expect(await probeOnce()).toMatch(expected);
});

test.each([
  `curl: (7) Failed to connect to ${gatewayHost} port 443: Connection refused`,
  "curl: (52) Empty reply from server",
  "curl: (56) Recv failure: Connection reset by peer",
  "curl: (35) OpenSSL SSL_connect: SSL_ERROR_SYSCALL",
])(
  "a gateway that is not answering yet is not settled, not a failure: %s",
  async (stderr) => {
    const cluster = settled();
    cluster.discoveryFailure = failure(stderr);
    await waitForKeycloakRealm(repository, clusterRunner(cluster).runner);
    expect(await probeOnce()).toContain(stderr);
  },
);

test("a gateway probe for an environment other than local is refused, naming the flag and the environment", async () => {
  const { runner, run } = fakeRunner();
  await expect(
    waitForKeycloakRealm(fakeRepository({ name: "vps" }), runner),
  ).rejects.toThrow(/platform-keycloak-realm-wait.*local.*"vps"/);
  expect(run).not.toHaveBeenCalled();
});

test("a miss resets the count of clean reads", async () => {
  const cluster = settled();
  const { runner } = clusterRunner(cluster);
  await waitForKeycloakRealm(repository, runner);
  const probe = vi.mocked(pollUntil).mock.calls[0]![1];
  for (let read = 0; read < SETTLED_READS - 1; read += 1) {
    await probe();
  }
  cluster.discovery = gatewayReply("");
  expect(await probe()).toMatch(/no issuer/);
  cluster.discovery = gatewayReply(answering);
  for (let read = 0; read < SETTLED_READS - 1; read += 1) {
    expect(await probe()).toBeDefined();
  }
  expect(await probe()).toBeUndefined();
});

test("a reply that is not JSON for the StatefulSet fails at once", async () => {
  const cluster = settled();
  cluster.statefulSet = "not json";
  await waitForKeycloakRealm(repository, clusterRunner(cluster).runner);
  await expect(probeOnce()).rejects.toThrow(/unreadable JSON/);
});

test.each([
  "Error from server (ServiceUnavailable): the server is currently unable to handle the request (get services keycloak-service:8080)",
  'Error from server (ServiceUnavailable): no endpoints available for service "keycloak-service"',
  "Error from server (InternalError): error trying to reach service: dial tcp 10.0.0.1:8080: connect: connection refused",
])(
  "a Keycloak that is restarting is reported as not ready, not as a failure: %s",
  async (stderr) => {
    const { runner, run } = fakeRunner(() => "");
    run.mockRejectedValue(failure(stderr));
    await waitForKeycloakRealm(repository, runner);
    expect(await probeOnce()).toContain(stderr);
  },
);

test("an error that waiting cannot clear is rethrown at once", async () => {
  const { runner, run } = fakeRunner();
  const forbidden = failure("Forbidden: services is forbidden");
  run.mockRejectedValue(forbidden);
  await waitForKeycloakRealm(repository, runner);
  await expect(probeOnce()).rejects.toBe(forbidden);
});

test("a rollout that never settles fails naming Keycloak, the rollout state, the last reply and the commands to run", async () => {
  vi.mocked(pollUntil).mockRejectedValue(
    new ReadinessTimeout(
      "the keycloak StatefulSet is still rolling out: 1 updated and 0 ready of 1 replicas, revision keycloak-a to keycloak-b",
    ),
  );
  const message = await waitForKeycloakRealm(
    repository,
    fakeRunner().runner,
  ).then(
    () => "",
    (error: Error) => error.message,
  );
  expect(message).toContain("Keycloak rollout");
  expect(message).toContain("5m");
  expect(message).toContain("still rolling out: 1 updated and 0 ready");
  expect(message).toContain(
    "kubectl --context k3d-kore-local --namespace keycloak get pods",
  );
  expect(message).toContain(
    "kubectl --context k3d-kore-local --namespace keycloak get statefulset,keycloak",
  );
});

test("a poll failure that is not a timeout is rethrown unchanged", async () => {
  const broken = new Error("kubeconfig is gone");
  vi.mocked(pollUntil).mockRejectedValue(broken);
  await expect(
    waitForKeycloakRealm(repository, fakeRunner().runner),
  ).rejects.toBe(broken);
});
