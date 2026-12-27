import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { loadRepository } from "../config/index.js";
import { assertExpectedCluster } from "../cluster/index.js";
import type { Runner } from "../runtime/index.js";
import type { KeycloakTestUsers } from "./keycloak-test-user.js";
import { runMakeStep, runProofPerson } from "./proof-person.js";
import {
  donePage,
  emptyState,
  fakeUsers,
  lines,
  recording,
  repositoryOf,
  replied,
  signInFormAt,
} from "./proof-person.fixtures.js";

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  keycloakHostname: () => "keycloak.platform.kore.internal",
  loadRepository: async () => ({
    environment: { kubeContext: "k3d-kore-local" },
    catalog: (await import("./proof-person.fixtures.js")).catalog,
  }),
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
  KeycloakTestUsers: { connect },
}));
vi.mock(
  "node:fs/promises",
  async () => (await import("./memory-files.fixtures.js")).memoryFilesPromises,
);

beforeEach(() => {
  vi.clearAllMocks();
});

const kubeContext = "k3d-kore-local";
const stateFileName = "proof-person.json";

async function startRun(saved?: object) {
  const state = await emptyState();
  if (saved !== undefined) {
    await writeFile(join(state, stateFileName), JSON.stringify(saved));
  }
  return { state, fake: fakeUsers(state) };
}

async function run(
  state: string,
  fake: ReturnType<typeof fakeUsers>,
  runner: Runner = recording().runner,
) {
  return runProofPerson(
    await loadRepository("local"),
    runner,
    fake.users,
    state,
  );
}

async function stopAtRollout(
  state: string,
  fake: ReturnType<typeof fakeUsers>,
) {
  await expect(
    run(state, fake, recording({ failRollout: true }).runner),
  ).rejects.toThrow("rollout did not finish");
}

test("applies the made-up person's subject as a ConfigMap, then restarts the service", async () => {
  const { state, fake } = await startRun();
  const { calls, runner } = recording();

  await run(state, fake, runner);

  expect(JSON.parse(calls[1]!.input)).toMatchObject({
    kind: "ConfigMap",
    metadata: {
      name: "agent-runtime-person",
      namespace: "agent-runtime--nonprod",
    },
    data: { "person-subject": "subject-1", "owner-login": "proof-person" },
  });
  expect(calls.map(({ args }) => args.slice(4, 6))).toEqual([
    ["get", "configmap"],
    ["create", "--filename=-"],
    ["rollout", "restart"],
    ["rollout", "status"],
  ]);
  expect(calls.every(({ args }) => args[1] === kubeContext)).toBe(true);
});

test("writes only the kube context, the username and the user id to disk, never the password", async () => {
  const { state, fake } = await startRun();
  const { calls, runner } = recording();

  await run(state, fake, runner);

  expect(JSON.parse(fake.stateAtRemoval[0]!)).toEqual({
    kubeContext,
    username: expect.stringMatching(/^proof-person-[0-9a-f]{8}$/),
    subject: "subject-1",
  });
  expect(fake.stateAtRemoval[0]).not.toContain(fake.passwords[0]!);
  expect(JSON.stringify(calls)).not.toContain(fake.passwords[0]!);
});

test("removes the person that an earlier run left before it makes another", async () => {
  const { state, fake } = await startRun({
    kubeContext,
    subject: "subject-earlier",
  });

  await run(state, fake);

  expect(fake.removed).toEqual(["subject-earlier", "subject-1"]);
});

test.each([
  [
    "finds and removes the person of a run that stopped after it saved the username",
    true,
    ["subject-seed-proof-person-stopped", "subject-1"],
  ],
  [
    "removes nothing for a run that stopped before the person was created",
    false,
    ["subject-1"],
  ],
] as const)("%s", async (_name, seeded, removed) => {
  const { state, fake } = await startRun({
    kubeContext,
    username: "proof-person-stopped",
  });
  if (seeded) {
    fake.seed("proof-person-stopped");
  }

  await run(state, fake);

  expect(fake.removed).toEqual(removed);
  expect(fake.live.size).toBe(0);
});

test("leaves one person at most when a run stops, and removes it on the next run", async () => {
  const { state, fake } = await startRun();

  await stopAtRollout(state, fake);
  expect(fake.live.size).toBe(1);

  await run(state, fake);

  expect(fake.peak()).toBe(1);
  expect(fake.live.size).toBe(0);
});

test("leaves the state directory with only the state file while a run is stopped, and empty after it", async () => {
  const { state, fake } = await startRun();

  await stopAtRollout(state, fake);
  expect(await readdir(state)).toEqual([stateFileName]);

  await run(state, fake);

  expect(await readdir(state)).toEqual([]);
});

test("refuses to replace a ConfigMap that another owner set, and changes nothing", async () => {
  const { state, fake } = await startRun();
  const { calls, runner } = recording({
    configMap: JSON.stringify({ data: { "owner-login": "someone-else" } }),
  });

  await expect(run(state, fake, runner)).rejects.toThrow(
    /owned by "someone-else", not by proof-person.*Leave that ConfigMap unchanged/,
  );
  expect(calls.map(({ args }) => args.slice(4, 5))).toEqual([["get"]]);
  expect(fake.live.size).toBe(0);
});

test("approves each code in turn, then removes the person", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording({
    replies: [
      replied({ body: signInFormAt("/login") }),
      replied({ body: donePage }),
      replied({ body: signInFormAt("/login") }),
      replied({ body: donePage }),
    ],
  });
  const fake = fakeUsers(state);

  await runProofPerson(
    repository,
    runner,
    fake.users,
    state,
    lines("ABCD-EFGH", "WXYZ-1234"),
  );

  const curls = calls.filter(({ command }) => command === "curl");
  expect(curls).toHaveLength(4);
  expect(curls[0]!.input).toContain("user_code=ABCD-EFGH");
  expect(curls[2]!.input).toContain("user_code=WXYZ-1234");
  expect(fake.live.size).toBe(0);
});

test("removes the person when a sign-in is refused", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { runner } = recording({
    replies: [replied({ body: "<p>Invalid code</p>" })],
  });
  const fake = fakeUsers(state);

  await expect(
    runProofPerson(repository, runner, fake.users, state, lines("ABCD-EFGH")),
  ).rejects.toThrow("no sign-in form");
  expect(fake.live.size).toBe(0);
});

test("runs again over the ConfigMap that an earlier run applied, and leaves no person", async () => {
  const { state, fake } = await startRun();
  const { calls, runner } = recording({
    configMap: JSON.stringify({
      metadata: { resourceVersion: "41" },
      data: {
        "person-subject": "subject-earlier",
        "owner-login": "proof-person",
      },
    }),
  });

  await run(state, fake, runner);

  expect(calls.map(({ args }) => args.slice(4, 6))).toEqual([
    ["get", "configmap"],
    ["replace", "--filename=-"],
    ["rollout", "restart"],
    ["rollout", "status"],
  ]);
  expect(JSON.parse(calls[1]!.input)).toMatchObject({
    metadata: { resourceVersion: "41" },
  });
  expect(fake.live.size).toBe(0);
  expect(await readdir(state)).toEqual([]);
});

test("stops when the ConfigMap appeared after the check, and restarts nothing", async () => {
  const { state, fake } = await startRun();
  const { calls, runner } = recording();
  const racing: Runner = {
    run: (command, args, options) =>
      args.includes("create")
        ? Promise.reject(
            new Error('configmaps "agent-runtime-person" already exists'),
          )
        : runner.run(command, args, options),
  };

  await expect(run(state, fake, racing)).rejects.toThrow("already exists");
  expect(calls.some(({ args }) => args.includes("restart"))).toBe(false);
});

test("a second run to completion on the same state leaves no person and no second effect", async () => {
  const { state, fake } = await startRun();

  await run(state, fake);
  const second = recording();
  await run(state, fake, second.runner);

  expect(fake.removed).toEqual(["subject-1", "subject-2"]);
  expect(fake.live.size).toBe(0);
  expect(await readdir(state)).toEqual([]);
  expect(
    second.calls.filter(({ args }) => args.includes("create")),
  ).toHaveLength(1);
});

test("refuses a saved state from another kube context, and changes nothing", async () => {
  const { state, fake } = await startRun({
    kubeContext: "k3d-kore-remote",
    subject: "subject-earlier",
  });
  const { calls, runner } = recording();

  await expect(run(state, fake, runner)).rejects.toThrow(
    /made in kube context "k3d-kore-remote".*Switch to kube context "k3d-kore-remote", remove the person it names by hand there/,
  );
  expect(calls).toEqual([]);
  expect(fake.removed).toEqual([]);
});

test("refuses a saved state with no kube context, and changes nothing", async () => {
  const { state, fake } = await startRun({ subject: "subject-earlier" });
  const { calls, runner } = recording();

  await expect(run(state, fake, runner)).rejects.toThrow(
    /has no kube context.*Nothing was changed/,
  );
  expect(calls).toEqual([]);
  expect(fake.removed).toEqual([]);
});

test.each(["nonprod", "prod"])(
  "the proof person runs on the local profile only: refuses %s before any call",
  async (name) => {
    const state = await emptyState();
    const { calls, runner } = recording();

    await expect(
      runMakeStep(repositoryOf(name, "managed"), runner, state, lines()),
    ).rejects.toThrow(
      "This step runs on the local profile only. Set `KORE_LIVE_ENVIRONMENT=local`, or leave it unset, and run the step again.",
    );
    expect(calls).toEqual([]);
    expect(connect).not.toHaveBeenCalled();
    expect(assertExpectedCluster).not.toHaveBeenCalled();
  },
);

test("the proof person runs on the local profile only: checks the cluster, then connects, then runs on local", async () => {
  const state = await emptyState();
  const fake = fakeUsers(state);
  const repository = repositoryOf("local", "k3d");
  const { runner } = recording();
  connect.mockResolvedValue(fake.users as unknown as KeycloakTestUsers);

  await runMakeStep(repository, runner, state, lines());

  expect(assertExpectedCluster).toHaveBeenCalledWith(repository, runner);
  expect(connect).toHaveBeenCalledWith(repository, runner);
  expect(
    vi.mocked(assertExpectedCluster).mock.invocationCallOrder[0]!,
  ).toBeLessThan(connect.mock.invocationCallOrder[0]!);
  expect(fake.removed).toEqual(["subject-1"]);
});
