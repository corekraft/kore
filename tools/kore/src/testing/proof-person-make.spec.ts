import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { SavedPerson } from "./proof-person-state.js";
import { runProofPerson } from "./proof-person.js";

const { memory } = vi.hoisted(() => ({
  memory: { state: undefined as SavedPerson | undefined },
}));

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  keycloakHostname: () => "keycloak.platform.kore.internal",
  loadRepository: async () => ({}),
}));
vi.mock("../cluster/index.js", () => ({
  assertExpectedCluster: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({
  liveEnvironment: () => "local",
  ProcessRunner: class {},
}));
vi.mock("./keycloak-test-user.js", () => ({
  defaultRealm: "platform",
  KeycloakTestUsers: { connect: vi.fn() },
}));
vi.mock("./proof-person-state.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./proof-person-state.js")>()),
  loadState: async () => memory.state,
  saveState: async (_state: string, saved: SavedPerson) => {
    memory.state = saved;
  },
  forgetState: async () => {
    memory.state = undefined;
  },
}));

const kubeContext = "k3d-kore-local";
const namespace = "agent-runtime--nonprod";
const catalogService = { name: "kore-agent-runtime", namespace };

interface Call {
  args: readonly string[];
  input: string;
}

function repository(components = [catalogService]): Repository {
  return {
    environment: { kubeContext },
    catalog: { components },
  } as unknown as Repository;
}

function fakeRunner() {
  const calls: Call[] = [];
  const runner: Runner = {
    run: async (_command, args, options) => {
      calls.push({ args: [...args], input: String(options?.input ?? "") });
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  return { calls, runner };
}

function fakeUsers() {
  const create = vi.fn(async (_username: string, _password: string) => {
    return "subject-1";
  });
  const remove = vi.fn(async (_subject: string) => {});
  const findIdByUsername = vi.fn(async (_username: string) => undefined);
  return { users: { create, remove, findIdByUsername }, create };
}

function namespaceOf(args: readonly string[]): string | undefined {
  return args[args.indexOf("--namespace") + 1];
}

beforeEach(() => {
  memory.state = undefined;
});

test("applies the ConfigMap and restarts the service in the namespace that the catalog gives kore-agent-runtime", async () => {
  const { users } = fakeUsers();
  const { calls, runner } = fakeRunner();

  await runProofPerson(repository(), runner, users, "proof-state");

  expect(calls.map(({ args }) => namespaceOf(args))).toEqual(
    calls.map(() => namespace),
  );
  expect(JSON.parse(calls[1]!.input)).toMatchObject({
    kind: "ConfigMap",
    metadata: { name: "agent-runtime-person", namespace },
  });
});

test("restarts the Deployment agent-runtime and waits for it, under the ConfigMap agent-runtime-person", async () => {
  const { users } = fakeUsers();
  const { calls, runner } = fakeRunner();

  await runProofPerson(repository(), runner, users, "proof-state");

  expect(calls.slice(2).map(({ args }) => args.slice(4))).toEqual([
    ["rollout", "restart", "deployment/agent-runtime"],
    ["rollout", "status", "deployment/agent-runtime", "--timeout=300s"],
  ]);
});

test("refuses to start when the catalog has no kore-agent-runtime, names the file to change, and calls nothing", async () => {
  const { users, create } = fakeUsers();
  const { calls, runner } = fakeRunner();

  await expect(
    runProofPerson(repository([]), runner, users, "proof-state"),
  ).rejects.toThrow(
    "No component named kore-agent-runtime. Add it to infra/catalog/components.yaml",
  );
  expect(calls).toEqual([]);
  expect(create).not.toHaveBeenCalled();
});
