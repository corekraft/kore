import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { runProofPerson } from "./proof-person.js";

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  keycloakHostname: () => "keycloak.platform.kore.internal",
  loadRepository: async () => ({
    environment: { kubeContext: "k3d-kore-local" },
  }),
}));
vi.mock("../runtime/index.js", () => ({
  liveEnvironment: () => "local",
  ProcessRunner: class {},
}));
vi.mock("./keycloak-test-user.js", () => ({
  defaultRealm: "platform",
  KeycloakTestUsers: class {},
}));

interface Call {
  command: string;
  args: readonly string[];
  input: string;
}

function recording({
  failRollout = false,
  configMap = "",
}: { failRollout?: boolean; configMap?: string } = {}) {
  const calls: Call[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({ command, args, input: String(options?.input ?? "") });
      if (failRollout && args.includes("status")) {
        return Promise.reject(new Error("rollout did not finish"));
      }
      const stdout = args.includes("get") ? configMap : "";
      return Promise.resolve({ stdout, stderr: "", code: 0 });
    },
  };
  return { calls, runner };
}

function fakeUsers(state: string) {
  const live = new Set<string>();
  const byUsername = new Map<string, string>();
  const passwords: string[] = [];
  const removed: string[] = [];
  const stateAtRemoval: string[] = [];
  let peak = 0;
  let made = 0;
  const users = {
    create: (username: string, password: string): Promise<string> => {
      made += 1;
      const subject = `subject-${made}`;
      passwords.push(password);
      byUsername.set(username, subject);
      live.add(subject);
      peak = Math.max(peak, live.size);
      return Promise.resolve(subject);
    },
    findIdByUsername: (username: string): Promise<string | undefined> => {
      const subject = byUsername.get(username);
      return Promise.resolve(
        subject !== undefined && live.has(subject) ? subject : undefined,
      );
    },
    remove: async (subject: string): Promise<void> => {
      stateAtRemoval.push(
        await readFile(join(state, "proof-person.json"), "utf8").catch(
          () => "",
        ),
      );
      removed.push(subject);
      live.delete(subject);
    },
  };
  const seed = (username: string): void => {
    const subject = `subject-seed-${username}`;
    byUsername.set(username, subject);
    live.add(subject);
    peak = Math.max(peak, live.size);
  };
  return {
    users,
    seed,
    live,
    passwords,
    removed,
    stateAtRemoval,
    peak: () => peak,
  };
}

async function emptyState(): Promise<string> {
  return mkdtemp(join(tmpdir(), "proof-person-"));
}

test("applies the made-up person's subject as a ConfigMap, then restarts the service", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording();

  await runProofPerson(repository, runner, fakeUsers(state).users, state);

  expect(JSON.parse(calls[1]!.input)).toMatchObject({
    kind: "ConfigMap",
    metadata: { name: "agent-runtime-person", namespace: "agent-runtime" },
    data: { "person-subject": "subject-1", "owner-login": "proof-person" },
  });
  expect(calls.map(({ args }) => args.slice(4, 6))).toEqual([
    ["get", "configmap"],
    ["create", "--filename=-"],
    ["rollout", "restart"],
    ["rollout", "status"],
  ]);
  expect(calls.every(({ args }) => args[1] === "k3d-kore-local")).toBe(true);
});

test("writes only the username and the user id to disk, never the password", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording();
  const fake = fakeUsers(state);

  await runProofPerson(repository, runner, fake.users, state);

  expect(JSON.parse(fake.stateAtRemoval[0]!)).toEqual({
    username: expect.stringMatching(/^proof-person-[0-9a-f]{8}$/),
    subject: "subject-1",
  });
  expect(fake.stateAtRemoval[0]).not.toContain(fake.passwords[0]!);
  expect(JSON.stringify(calls)).not.toContain(fake.passwords[0]!);
});

test("removes the person that an earlier run left before it makes another", async () => {
  const state = await emptyState();
  await writeFile(
    join(state, "proof-person.json"),
    JSON.stringify({ subject: "subject-earlier" }),
  );
  const repository = await loadRepository("local");
  const fake = fakeUsers(state);

  await runProofPerson(repository, recording().runner, fake.users, state);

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
  const state = await emptyState();
  await writeFile(
    join(state, "proof-person.json"),
    JSON.stringify({ username: "proof-person-stopped" }),
  );
  const repository = await loadRepository("local");
  const fake = fakeUsers(state);
  if (seeded) {
    fake.seed("proof-person-stopped");
  }

  await runProofPerson(repository, recording().runner, fake.users, state);

  expect(fake.removed).toEqual(removed);
  expect(fake.live.size).toBe(0);
});

test("leaves one person at most when a run stops, and removes it on the next run", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const fake = fakeUsers(state);

  await expect(
    runProofPerson(
      repository,
      recording({ failRollout: true }).runner,
      fake.users,
      state,
    ),
  ).rejects.toThrow("rollout did not finish");
  expect(fake.live.size).toBe(1);

  await runProofPerson(repository, recording().runner, fake.users, state);

  expect(fake.peak()).toBe(1);
  expect(fake.live.size).toBe(0);
});

test("leaves the state directory with only the state file while a run is stopped, and empty after it", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const fake = fakeUsers(state);

  await expect(
    runProofPerson(
      repository,
      recording({ failRollout: true }).runner,
      fake.users,
      state,
    ),
  ).rejects.toThrow("rollout did not finish");
  expect(await readdir(state)).toEqual(["proof-person.json"]);

  await runProofPerson(repository, recording().runner, fake.users, state);

  expect(await readdir(state)).toEqual([]);
});

test("refuses to replace a ConfigMap that another owner set, and changes nothing", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording({
    configMap: JSON.stringify({ data: { "owner-login": "someone-else" } }),
  });
  const fake = fakeUsers(state);

  await expect(
    runProofPerson(repository, runner, fake.users, state),
  ).rejects.toThrow(
    /owned by "someone-else", not by proof-person.*Leave that ConfigMap unchanged/,
  );
  expect(calls.map(({ args }) => args.slice(4, 5))).toEqual([["get"]]);
  expect(fake.live.size).toBe(0);
});

test("runs again over the ConfigMap that an earlier run applied, and leaves no person", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording({
    configMap: JSON.stringify({
      metadata: { resourceVersion: "41" },
      data: {
        "person-subject": "subject-earlier",
        "owner-login": "proof-person",
      },
    }),
  });
  const fake = fakeUsers(state);

  await runProofPerson(repository, runner, fake.users, state);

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
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording();
  const racing: Runner = {
    run: (command, args, options) =>
      args.includes("create")
        ? Promise.reject(
            new Error('configmaps "agent-runtime-person" already exists'),
          )
        : runner.run(command, args, options),
  };

  await expect(
    runProofPerson(repository, racing, fakeUsers(state).users, state),
  ).rejects.toThrow("already exists");
  expect(calls.some(({ args }) => args.includes("restart"))).toBe(false);
});
