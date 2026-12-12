import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import {
  CommandError,
  ProcessRunner,
  type Runner,
} from "../../src/runtime/index.js";
import {
  baselineEnvironments,
  renderBaselineHash,
} from "./render-baseline-support.js";

const commit = "0123456789abcdef0123456789abcdef01234567";
const otherCommit = "89abcdef0123456789abcdef0123456789abcdef";

async function hashWith(
  repository: Repository,
  runner: Runner,
  checkout: string,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "kore-render-baseline-"));
  try {
    return await renderBaselineHash(repository, runner, checkout, directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function helmPrints(stdout: string): Runner {
  return {
    async run() {
      return { stdout, stderr: "", code: 0 };
    },
  };
}

test("two offline baseline renders of each environment print one hash each, and the second run prints the same hash", async () => {
  const runner = new ProcessRunner();
  for (const environment of baselineEnvironments) {
    const repository = await loadRepository(environment);
    const first = await hashWith(repository, runner, commit);
    const second = await hashWith(repository, runner, commit);
    assert.match(first, /^[0-9a-f]{64}$/);
    assert.equal(second, first);
  }
});

test("gives the same hash for one render at two commits, because the commit is a placeholder", async () => {
  const repository = await loadRepository("vps");
  const first = await hashWith(
    repository,
    helmPrints(`revision: ${commit}\n`),
    commit,
  );
  const second = await hashWith(
    repository,
    helmPrints(`revision: ${otherCommit}\n`),
    otherCommit,
  );
  assert.equal(second, first);
});

test("gives a different hash when a byte other than the commit changes", async () => {
  const repository = await loadRepository("vps");
  const one = await hashWith(repository, helmPrints("replicas: 1\n"), commit);
  const two = await hashWith(repository, helmPrints("replicas: 2\n"), commit);
  assert.notEqual(two, one);
});

test("a baseline render whose helm call fails is refused, and the refusal names the environment", async () => {
  const repository = await loadRepository("vps");
  const failingHelm: Runner = {
    async run(command, args) {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: "helm exited 1",
        code: 1,
      });
    },
  };
  await assert.rejects(
    hashWith(repository, failingHelm, commit),
    /render for vps failed: helm template .* failed \(1\): helm exited 1/,
  );
});

test("rethrows a bug in the render unchanged, so it is not reported as a failed render", async () => {
  const repository = await loadRepository("vps");
  const bug = new TypeError("cannot read a value of undefined");
  const buggyHelm: Runner = {
    async run() {
      throw bug;
    },
  };
  await assert.rejects(
    hashWith(repository, buggyHelm, commit),
    (error) => error === bug,
  );
});
