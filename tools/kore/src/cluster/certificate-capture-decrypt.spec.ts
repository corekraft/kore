import { access, constants, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test } from "vitest";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { captureCertificateSecret } from "./certificate-capture.js";
import { SECRET_FIXTURE_JSON } from "../testing/index.js";
import { encryptDump } from "./backup-tools.js";
import type { ObjectStore } from "./backup-s3.js";

const REAL_BINARIES = ["age", "age-keygen"];

async function onPath(name: string): Promise<boolean> {
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  for (const dir of dirs) {
    try {
      await access(join(dir, name), constants.X_OK);
      return true;
    } catch {
      continue;
    }
  }
  return false;
}

async function identityFor(
  runner: Runner,
  directory: string,
  name: string,
): Promise<{ file: string; recipient: string }> {
  const file = join(directory, name);
  const made = await runner.run("age-keygen", ["-o", file], { capture: true });
  const recipient = made.stderr.match(/age1[0-9a-z]+/)?.[0];
  if (recipient === undefined) {
    throw new Error(`age-keygen printed no public recipient for ${name}`);
  }
  return { file, recipient };
}

test("the uploaded object does not decrypt without the recipient", async (context) => {
  const missing = [];
  for (const name of REAL_BINARIES) {
    if (!(await onPath(name))) {
      missing.push(name);
    }
  }
  if (missing.length > 0) {
    context.skip(
      `skipped: ${missing.join(" and ")} is not on the PATH, so the real age proof cannot run here. It runs where age is installed, such as a developer machine or kore-agents.`,
    );
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "certificate-capture-"));
  try {
    const runner = new ProcessRunner();
    const vps = await identityFor(runner, directory, "vps.txt");
    const recovery = await identityFor(runner, directory, "recovery.txt");
    const outsider = await identityFor(runner, directory, "outsider.txt");
    let stored = Buffer.alloc(0);
    const store: ObjectStore = {
      put: async (_key, body) => {
        stored = body;
      },
    };
    await captureCertificateSecret(
      {
        environment: {
          name: "nonprod",
          features: { "certificate-capture": true },
        },
        recipients: [vps.recipient, recovery.recipient],
        store,
        encrypt: (recipients, plaintext) =>
          encryptDump(runner, recipients, plaintext),
        now: () => new Date("2026-12-17T04:05:06.000Z"),
      },
      { name: "kore-platform-wildcard-tls", json: SECRET_FIXTURE_JSON },
    );
    const decrypt = (identity: string) =>
      runner.run("age", ["--decrypt", "--identity", identity], {
        capture: true,
        input: stored.toString("utf8"),
      });
    expect((await decrypt(vps.file)).stdout).toBe(SECRET_FIXTURE_JSON);
    await expect(decrypt(outsider.file)).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
