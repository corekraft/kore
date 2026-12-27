import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type TestContext } from "vitest";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { ageArguments } from "./export.js";
import { binaryOnPath } from "./age-binary-support.js";
import { buildOpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";
import {
  decryptOpenBaoSnapshot,
  type OpenBaoSnapshotExpectation,
} from "./restore-openbao.js";

const REAL_BINARIES = ["age", "age-keygen"];
const SEAL_KEY_ID = ["seal", "one"].join("-");
const PLAIN = Buffer.from([0, 255, 1, 128, 10, 13, 0, 42]);
const OBJECT = "vps/kore-openbao/openbao/raft/2026-12-27T04-05-06Z.snap.age";
const EXPECTED: OpenBaoSnapshotExpectation = {
  environment: "vps",
  sealKeyId: SEAL_KEY_ID,
};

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

async function requireRealAge(context: TestContext): Promise<boolean> {
  const missing = REAL_BINARIES.filter((name) => !binaryOnPath(name));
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

async function sealedSnapshot(
  runner: Runner,
  recipient: string,
): Promise<{ stored: Buffer; manifest: string }> {
  const encrypted = await runner.run("age", ageArguments([recipient]), {
    capture: true,
    inputBytes: PLAIN,
  });
  const manifest = buildOpenBaoSnapshotManifest({
    environment: "vps",
    createdAt: "2026-12-27T04:05:06.000Z",
    namespace: "kore-openbao",
    cluster: "openbao",
    file: "2026-12-27T04-05-06Z.snap.age",
    ciphertext: encrypted.stdout,
    kind: "off-host",
    recipients: [recipient],
    dumpVersion: "2.5.0",
    sealKeyId: SEAL_KEY_ID,
  });
  return {
    stored: Buffer.from(encrypted.stdout),
    manifest: JSON.stringify(manifest),
  };
}

test("a checked snapshot decrypts to its exact bytes with the identity that age-keygen made", async (context) => {
  if (!(await requireRealAge(context))) {
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "openbao-restore-"));
  try {
    const runner = new ProcessRunner();
    const identity = await identityFor(runner, directory, "controller.txt");
    const { stored, manifest } = await sealedSnapshot(
      runner,
      identity.recipient,
    );
    const restored = await decryptOpenBaoSnapshot(
      { object: OBJECT, stored, manifest },
      EXPECTED,
      async (bytes) =>
        (
          await runner.run("age", ["--decrypt", "--identity", identity.file], {
            capture: true,
            inputBytes: bytes,
            output: "bytes",
          })
        ).stdoutBytes ?? Buffer.alloc(0),
    );
    expect(restored.plaintext.equals(PLAIN)).toBe(true);
    expect(restored.object).toBe(OBJECT);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("an identity made for another key cannot open a checked snapshot", async (context) => {
  if (!(await requireRealAge(context))) {
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "openbao-restore-"));
  try {
    const runner = new ProcessRunner();
    const controller = await identityFor(runner, directory, "controller.txt");
    const outsider = await identityFor(runner, directory, "outsider.txt");
    const { stored, manifest } = await sealedSnapshot(
      runner,
      controller.recipient,
    );
    await expect(
      decryptOpenBaoSnapshot(
        { object: OBJECT, stored, manifest },
        EXPECTED,
        (bytes) =>
          runner
            .run("age", ["--decrypt", "--identity", outsider.file], {
              capture: true,
              inputBytes: bytes,
              output: "bytes",
            })
            .then((result) => result.stdoutBytes ?? Buffer.alloc(0)),
      ),
    ).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
