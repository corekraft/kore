import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { platformRender } from "./render.js";

const canaryFile = "kore-platform-canary.yaml";
const canaryChart = "infra/charts/platform-canary";
const canaryManifest = [
  "apiVersion: platform.kore.dev/v1alpha1",
  "kind: PostgreSQLInstance",
  "metadata:",
  "  name: canary-db",
  "",
].join("\n");

async function withFlag(
  environment: string,
  databaseBackups: boolean,
): Promise<Repository> {
  const repository = await loadRepository(environment);
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "database-backups": databaseBackups,
      },
    },
  };
}

function fakeRunner(helmCalls: string[]): Runner {
  return {
    async run(command, args) {
      if (command === "helm") {
        const call = args.join(" ");
        helmCalls.push(call);
        return {
          stdout: call.includes(canaryChart) ? canaryManifest : "",
          stderr: "",
          code: 0,
        };
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
}

async function rendered(
  repository: Repository,
  check: (output: {
    files: string[];
    helmCalls: string[];
    read: (name: string) => Promise<string>;
  }) => void | Promise<void>,
): Promise<void> {
  const output = await mkdtemp(join(tmpdir(), "kore-render-canary-"));
  const helmCalls: string[] = [];
  try {
    await platformRender(repository, fakeRunner(helmCalls), output, {
      offline: true,
    });
    return await check({
      files: await readdir(output),
      helmCalls,
      read: (name) => readFile(join(output, name), "utf8"),
    });
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

test("the nonprod render writes no kore-platform-canary file while database-backups is off", async () => {
  await rendered(await withFlag("nonprod", false), ({ files }) => {
    assert.ok(!files.includes(canaryFile), `${canaryFile} is absent`);
  });
});

test("the prod render writes no kore-platform-canary file while database-backups is off", async () => {
  await rendered(await withFlag("prod", false), ({ files }) => {
    assert.ok(!files.includes(canaryFile), `${canaryFile} is absent`);
  });
});

test("with database-backups off the render never asks helm to template the canary chart", async () => {
  await rendered(await withFlag("nonprod", false), ({ helmCalls }) => {
    assert.ok(
      helmCalls.every((call) => !call.includes(canaryChart)),
      "helm is not asked to template the canary chart",
    );
  });
});

test("with database-backups on the render writes kore-platform-canary holding the canary-db PostgreSQLInstance", async () => {
  await rendered(await withFlag("nonprod", true), async ({ files, read }) => {
    assert.ok(files.includes(canaryFile), `${canaryFile} is written`);
    assert.match(await read(canaryFile), /^kind: PostgreSQLInstance$/m);
  });
});
