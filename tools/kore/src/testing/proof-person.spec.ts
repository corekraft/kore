import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { runProofPerson } from "./proof-person.js";

vi.mock("../config/index.js", () => ({
  loadRepository: async () => ({
    environment: { kubeContext: "k3d-kore-local" },
  }),
}));
vi.mock("../runtime/index.js", () => ({
  liveEnvironment: () => "local",
  ProcessRunner: class {},
}));
vi.mock("./keycloak-test-user.js", () => ({ KeycloakTestUsers: class {} }));

const kubeContext = "k3d-kore-local";
const stateFileName = "proof-person.json";

function recording({ failRollout = false, configMap = "" } = {}) {
  const calls: { command: string; args: readonly string[]; input: string }[] =
    [];
  const runner: Runner = {
    run: async (command, args, options) => {
      calls.push({ command, args, input: String(options?.input ?? "") });
      if (failRollout && args.includes("status")) {
        throw new Error("rollout did not finish");
      }
      return {
        stdout: args.includes("get") ? configMap : "",
        stderr: "",
        code: 0,
      };
    },
  };
  return { calls, runner };
}

function fakeUsers(state: string) {
  const live = new Map<string, string>();
  const passwords: string[] = [];
  const removed: string[] = [];
  const stateAtRemoval: string[] = [];
  let peak = 0;
  const add = (username: string, subject: string): void => {
    live.set(subject, username);
    peak = Math.max(peak, live.size);
  };
  const users = {
    create: async (username: string, password: string) => {
      passwords.push(password);
      const subject = `subject-${passwords.length}`;
      add(username, subject);
      return subject;
    },
    findIdByUsername: async (username: string) =>
      [...live].find(([, name]) => name === username)?.[0],
    remove: async (subject: string) => {
      stateAtRemoval.push(
        await readFile(join(state, stateFileName), "utf8").catch(() => ""),
      );
      removed.push(subject);
      live.delete(subject);
    },
  };
  return {
    users,
    live,
    passwords,
    removed,
    stateAtRemoval,
    peak: () => peak,
    seed: (username: string) => add(username, `subject-seed-${username}`),
  };
}

async function startRun(saved?: object) {
  const state = await mkdtemp(join(tmpdir(), "proof-person-"));
  if (saved !== undefined) {
    await writeFile(join(state, stateFileName), JSON.stringify(saved));
  }
  return { state, fake: fakeUsers(state) };
}

async function run(
  state: string,
  fake: ReturnType<typeof fakeUsers>,
  runner = recording().runner,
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
    metadata: { name: "agent-runtime-person", namespace: "agent-runtime" },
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
