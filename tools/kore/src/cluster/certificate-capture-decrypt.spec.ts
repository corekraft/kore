import { access, constants, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test, type TestContext } from "vitest";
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

function recipientStanzas(armored: string): string[] {
  const body = armored
    .split("\n")
    .filter((line) => line !== "" && !line.startsWith("-----"))
    .join("");
  return Buffer.from(body, "base64")
    .toString("utf8")
    .split("\n")
    .filter((line) => line.startsWith("-> "));
}

async function requireRealAge(context: TestContext): Promise<boolean> {
  const missing = [];
  for (const name of REAL_BINARIES) {
    if (!(await onPath(name))) {
      missing.push(name);
    }
  }
  if (missing.length === 0) {
    return true;
  }
  const absent = `${missing.join(" and ")} is not on the PATH, so the real age proof cannot run.`;
  if (process.env.CI) {
    throw new Error(
      `${absent} In CI this proof must run, not skip: install age in the job that runs this spec.`,
    );
  }
  context.skip(
    `skipped: ${absent} It runs where age is installed, such as a developer machine or kore-agents.`,
  );
  return false;
}

async function captureWithRealAge(
  directory: string,
  runner: Runner,
): Promise<{
  stored: Buffer;
  vps: string;
  recovery: string;
  outsider: string;
}> {
  const vps = await identityFor(runner, directory, "vps.txt");
  const recovery = await identityFor(runner, directory, "recovery.txt");
  const outsider = await identityFor(runner, directory, "outsider.txt");
  let stored = Buffer.alloc(0);
  const siblingRule = [outsider.recipient, recovery.recipient];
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
      otherRealDataRules: [siblingRule],
      store,
      encrypt: (recipients, plaintext) =>
        encryptDump(runner, recipients, plaintext),
      now: () => new Date("2026-12-17T04:05:06.000Z"),
    },
    { name: "kore-platform-wildcard-tls", json: SECRET_FIXTURE_JSON },
  );
  return {
    stored,
    vps: vps.file,
    recovery: recovery.file,
    outsider: outsider.file,
  };
}

test("the uploaded object names exactly one recipient", async (context) => {
  if (!(await requireRealAge(context))) {
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "certificate-capture-"));
  try {
    const runner = new ProcessRunner();
    const { stored } = await captureWithRealAge(directory, runner);
    expect(recipientStanzas(stored.toString("utf8"))).toHaveLength(1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the vps identity cannot decrypt the uploaded object, and only the recovery identity can", async (context) => {
  if (!(await requireRealAge(context))) {
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "certificate-capture-"));
  try {
    const runner = new ProcessRunner();
    const { stored, vps, recovery, outsider } = await captureWithRealAge(
      directory,
      runner,
    );
    const decrypt = (identity: string) =>
      runner.run("age", ["--decrypt", "--identity", identity], {
        capture: true,
        input: stored.toString("utf8"),
      });
    expect((await decrypt(recovery)).stdout).toBe(SECRET_FIXTURE_JSON);
    await expect(decrypt(vps)).rejects.toThrow();
    await expect(decrypt(outsider)).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
