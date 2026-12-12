import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  CommandError,
  ProcessRunner,
  type Runner,
} from "../../src/runtime/index.js";
import {
  baselineEnvironments,
  renderBaselineHash,
} from "../../src/platform/index.js";

const commit = "0123456789abcdef0123456789abcdef01234567";

async function hashOf(environment: string, runner: Runner): Promise<string> {
  const repository = await loadRepository(environment);
  const directory = await mkdtemp(join(tmpdir(), "kore-render-baseline-"));
  try {
    return await renderBaselineHash(repository, runner, commit, directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("two offline baseline renders of each environment print one hash each, and the second run prints the same hash", async () => {
  const runner = new ProcessRunner();
  for (const environment of baselineEnvironments) {
    const first = await hashOf(environment, runner);
    const second = await hashOf(environment, runner);
    assert.match(first, /^[0-9a-f]{64}$/);
    assert.equal(second, first);
  }
});

test("a baseline render whose helm call fails is refused, and the refusal names the environment", async () => {
  const failingHelm: Runner = {
    async run(command, args, options) {
      if (command === "helm") {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: "helm exited 1",
          code: 1,
        });
      }
      return new ProcessRunner().run(command, args, options);
    },
  };
  await assert.rejects(
    hashOf("vps", failingHelm),
    /render for vps failed: helm template .* failed \(1\): helm exited 1/,
  );
});
