import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { proofPersonMakeCommand } from "./proof-person-sign-in.js";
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

function fakeRunner(
  fail: (args: readonly string[]) => string | undefined = () => undefined,
) {
  const calls: Call[] = [];
  const runner: Runner = {
    run: async (_command, args, options) => {
      calls.push({ args: [...args], input: String(options?.input ?? "") });
      const message = fail(args);
      if (message !== undefined) {
        throw new Error(message);
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  return { calls, runner };
}

function fakeUsers({
  createFails = false,
  removeFails = false,
}: { createFails?: boolean; removeFails?: boolean } = {}) {
  const removed: string[] = [];
  const create = vi.fn(async (_username: string, _password: string) => {
    if (createFails) {
      throw new Error("keycloak is unavailable");
    }
    return "subject-1";
  });
  const remove = vi.fn(async (subject: string) => {
    if (removeFails) {
      throw new Error("keycloak refused the removal");
    }
    removed.push(subject);
  });
  const findIdByUsername = vi.fn(async (_username: string) => undefined);
  return { users: { create, remove, findIdByUsername }, create, removed };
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

test("restarts the Deployment agent-runtime and waits for it until it is rolled out", async () => {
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
    new Error(
      `No component named kore-agent-runtime. Add it to infra/catalog/components.yaml. Then run ${proofPersonMakeCommand}`,
    ),
  );
  expect(calls).toEqual([]);
  expect(create).not.toHaveBeenCalled();
});

test.each([
  [
    "the ConfigMap cannot be created",
    "create",
    'configmaps "agent-runtime-person" is forbidden',
  ],
  [
    "the Deployment cannot restart",
    "restart",
    'deployments.apps "agent-runtime" is forbidden',
  ],
  ["the rollout does not finish", "status", "rollout did not finish"],
] as const)(
  "removes the person it made and forgets its state when %s",
  async (_name, verb, message) => {
    const { users, removed } = fakeUsers();
    const { runner } = fakeRunner((args) =>
      args.includes(verb) ? message : undefined,
    );

    await expect(
      runProofPerson(repository(), runner, users, "proof-state"),
    ).rejects.toThrow(message);
    expect(removed).toEqual(["subject-1"]);
    expect(memory.state).toBeUndefined();
  },
);

test("keeps the state that a newer run saved while this run was failing", async () => {
  const { users, removed } = fakeUsers();
  const newer = {
    kubeContext,
    username: "proof-person-newer",
    subject: "subject-newer",
  };
  const { runner } = fakeRunner((args) => {
    if (!args.includes("create")) {
      return undefined;
    }
    memory.state = newer;
    return 'configmaps "agent-runtime-person" is forbidden';
  });

  await expect(
    runProofPerson(repository(), runner, users, "proof-state"),
  ).rejects.toThrow("is forbidden");
  expect(removed).toEqual(["subject-1"]);
  expect(memory.state).toEqual(newer);
});

test("removes nothing and keeps the saved username when the person cannot be created", async () => {
  const { users, removed } = fakeUsers({ createFails: true });
  const { runner } = fakeRunner();

  await expect(
    runProofPerson(repository(), runner, users, "proof-state"),
  ).rejects.toThrow("keycloak is unavailable");
  expect(removed).toEqual([]);
  expect(memory.state).toEqual({ kubeContext, username: expect.any(String) });
});

test("keeps the first error of the step, reports the failed removal beside it with the user name, and keeps the saved state", async () => {
  const { users } = fakeUsers({ removeFails: true });
  const { runner } = fakeRunner((args) =>
    args.includes("status") ? "rollout did not finish" : undefined,
  );

  const failure = await runProofPerson(
    repository(),
    runner,
    users,
    "proof-state",
  ).then(
    () => undefined,
    (error: unknown) => error,
  );

  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toMatch(
    /^rollout did not finish\..*proof-person-[0-9a-f]{8}.*keycloak refused the removal/,
  );
  expect((failure as Error).cause).toEqual(new Error("rollout did not finish"));
  expect(memory.state).toEqual({
    kubeContext,
    username: expect.stringMatching(/^proof-person-[0-9a-f]{8}$/),
    subject: "subject-1",
  });
});
