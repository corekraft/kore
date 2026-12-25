import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { makeProofPerson } from "./proof-person.js";

interface Call {
  command: string;
  args: readonly string[];
  input: string;
}

function recording() {
  const calls: Call[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({ command, args, input: String(options?.input ?? "") });
      return Promise.resolve({ stdout: "", stderr: "", code: 0 });
    },
  };
  return { calls, runner };
}

const users = {
  create: (): Promise<string> => Promise.resolve("subject-of-the-person"),
};

async function madePerson() {
  const state = await mkdtemp(join(tmpdir(), "proof-person-"));
  const repository = await loadRepository("local");
  const made = recording();
  await makeProofPerson(repository, made.runner, users, state);
  const stored = JSON.parse(
    await readFile(join(state, "proof-person.json"), "utf8"),
  ) as { username: string; password: string };
  return { state, repository, made, stored };
}

test("gives the service the subject of the made-up person, and restarts it", async () => {
  const { made } = await madePerson();

  expect(JSON.parse(made.calls[0]!.input)).toMatchObject({
    kind: "ConfigMap",
    metadata: { name: "agent-runtime-person", namespace: "agent-runtime" },
    data: {
      "person-subject": "subject-of-the-person",
      "owner-login": "proof-person",
    },
  });
  expect(made.calls.map(({ args }) => args.slice(4, 6))).toEqual([
    ["apply", "--filename=-"],
    ["rollout", "restart"],
    ["rollout", "status"],
  ]);
  expect(made.calls.every(({ args }) => args[1] === "k3d-kore-local")).toBe(
    true,
  );
});

test("keeps the password only in a state file that its owner alone reads", async () => {
  const { state, made, stored } = await madePerson();

  expect(stored.password.length).toBeGreaterThanOrEqual(32);
  expect((await stat(join(state, "proof-person.json"))).mode & 0o777).toBe(
    0o600,
  );
  expect(JSON.stringify(made.calls)).not.toContain(stored.password);
});
