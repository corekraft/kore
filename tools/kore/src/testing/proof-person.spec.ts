import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { runProofPerson } from "./proof-person.js";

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
  const passwords: string[] = [];
  const removed: string[] = [];
  const stateAtRemoval: string[] = [];
  let peak = 0;
  let made = 0;
  const users = {
    create: (_username: string, password: string): Promise<string> => {
      made += 1;
      const subject = `subject-${made}`;
      passwords.push(password);
      live.add(subject);
      peak = Math.max(peak, live.size);
      return Promise.resolve(subject);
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
  return { users, live, passwords, removed, stateAtRemoval, peak: () => peak };
}

async function emptyState(): Promise<string> {
  return mkdtemp(join(tmpdir(), "proof-person-"));
}

test("gives the service the subject of the made-up person, and restarts it", async () => {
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
    ["apply", "--filename=-"],
    ["rollout", "restart"],
    ["rollout", "status"],
  ]);
  expect(calls.every(({ args }) => args[1] === "k3d-kore-local")).toBe(true);
});

test("holds the password in memory and writes only the user id to disk", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording();
  const fake = fakeUsers(state);

  await runProofPerson(repository, runner, fake.users, state);

  expect(fake.stateAtRemoval[0]).toBe(JSON.stringify({ subject: "subject-1" }));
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

test("refuses to replace a ConfigMap that another owner set, and changes nothing", async () => {
  const state = await emptyState();
  const repository = await loadRepository("local");
  const { calls, runner } = recording({
    configMap: JSON.stringify({ data: { "owner-login": "someone-else" } }),
  });
  const fake = fakeUsers(state);

  await expect(
    runProofPerson(repository, runner, fake.users, state),
  ).rejects.toThrow('owned by "someone-else", not by proof-person');
  expect(calls.map(({ args }) => args.slice(4, 5))).toEqual([["get"]]);
  expect(fake.live.size).toBe(0);
});
