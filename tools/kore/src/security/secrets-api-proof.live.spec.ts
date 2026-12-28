import assert from "node:assert/strict";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { ProcessRunner } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to run the secrets API proof on kore-local"
      : false,
  timeout: 30 * 60 * 1000,
};

const files: ProofFiles = {
  async write(path, text) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  },
  read: (path) => readFile(path, "utf8"),
  async entries(path) {
    const found = await readdir(path, { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") {
          return [];
        }
        throw error;
      },
    );
    return found.map((entry) => ({
      name: entry.name,
      directory: entry.isDirectory(),
    }));
  },
  async removeFile(path) {
    await rm(path, { force: true });
  },
  async removeDir(path) {
    await rm(path, { recursive: true, force: true });
  },
};

test(
  "the secrets API answers on kore-local, refuses two calls and shows no made-up value",
  live,
  async () => {
    const root = fileURLToPath(new URL("../../../../../", import.meta.url));
    const result = await runSecretsApiProof({
      runner: new ProcessRunner(),
      root,
      files,
      report: (line) => console.log(line),
    });
    const failed = result.checks
      .filter((check) => !check.holds)
      .map((check) => check.name);
    assert.deepEqual(
      failed,
      [],
      `the proof has failing checks: ${failed.join("; ")}`,
    );
  },
);
