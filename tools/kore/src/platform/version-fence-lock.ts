import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { errorMessage } from "./probe.js";
import { describeSigners } from "./release-lock.js";
import type { LockDigestEntry } from "./version-fence-write.js";

const releaseTag = /@refs\/tags\/(v\d+\.\d+\.\d+)$/;

export async function readLockRecord(
  path: string,
): Promise<{ entry: LockDigestEntry; tag: string | undefined }> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new Error(
      `the lock ${path} is unreadable: ${errorMessage(error)}. platform up cannot record the version without it. Pass the platform-charts.lock.json attached to the release, then rerun platform up.`,
    );
  }
  const lock = parseLock(path, text);
  return {
    entry: {
      asset: basename(path),
      digest: `sha256:${createHash("sha256").update(text).digest("hex")}`,
      signer: describeSigners(lock),
    },
    tag: signedTag(signersOf(lock)),
  };
}

function parseLock(path: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(
      `the lock ${path} is not JSON, so platform up cannot record its digest: ${errorMessage(error)}. Pass the platform-charts.lock.json attached to the release, then rerun platform up.`,
    );
  }
}

function signersOf(lock: unknown): string[] {
  const signers =
    typeof lock === "object" && lock !== null && "authorizedSigners" in lock
      ? lock.authorizedSigners
      : undefined;
  return Array.isArray(signers)
    ? signers.filter((signer): signer is string => typeof signer === "string")
    : [];
}

function signedTag(signers: readonly string[]): string | undefined {
  return signers
    .map((signer) => releaseTag.exec(signer)?.[1])
    .find((tag) => tag !== undefined);
}
