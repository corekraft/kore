import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import type { Runner, RunOptions } from "../../src/runtime/index.js";
import { applyRegistryPullSecret } from "../../src/images/index.js";

const password = "NEW-READ-PASSWORD";
const credential = { username: "kore-read-abcd", password };

interface Call {
  args: readonly string[];
  options?: RunOptions;
}

function recordingRunner(calls: Call[], fail?: string): Runner {
  return {
    async run(_command, args, options) {
      calls.push({ args, ...(options ? { options } : {}) });
      if (fail !== undefined) {
        throw new Error(fail);
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
}

test("the pull Secret reaches the namespace through stdin, with the read credential and no password in an argument", async () => {
  const repository = await loadRepository("local");
  const calls: Call[] = [];

  await applyRegistryPullSecret(
    repository,
    recordingRunner(calls),
    "reference",
    credential,
  );

  expect(calls).toHaveLength(1);
  const [call] = calls;
  expect(call?.args.join(" ")).not.toContain(password);
  expect(call?.args).toContain("--filename=-");
  const list = JSON.parse(call?.options?.input ?? "{}");
  expect(list.items).toHaveLength(1);
  expect(list.items[0].metadata).toEqual({
    name: "kore-registry-read",
    namespace: "reference",
    labels: { "app.kubernetes.io/managed-by": "kore-app" },
  });
  const dockerconfig: {
    auths: Record<string, { username: string; password: string }>;
  } = JSON.parse(
    Buffer.from(list.items[0].data[".dockerconfigjson"], "base64").toString(
      "utf8",
    ),
  );
  const [entry] = Object.values(dockerconfig.auths);
  expect(entry?.username).toBe(credential.username);
  expect(entry?.password).toBe(password);
});

test("a failed apply reaches the caller with kubectl's error text unchanged when the text names no password", async () => {
  const repository = await loadRepository("local");

  await expect(
    applyRegistryPullSecret(
      repository,
      recordingRunner([], "kubectl rejected the Secret"),
      "reference",
      credential,
    ),
  ).rejects.toHaveProperty("message", "kubectl rejected the Secret");
});
