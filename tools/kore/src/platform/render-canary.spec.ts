import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { platformRender } from "./render.js";

const canaryFile = "kore-platform-canary.yaml";
const canaryManifest =
  "kind: PostgreSQLInstance\nmetadata:\n  name: canary-db\n";

const runner: Runner = {
  async run(_command, args) {
    const canaryChart = args.join(" ").includes("infra/charts/platform-canary");
    return { stdout: canaryChart ? canaryManifest : "", stderr: "", code: 0 };
  },
};

async function renderOffline(environment: string, databaseBackups: boolean) {
  const base = await loadRepository(environment);
  const repository = {
    ...base,
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        "database-backups": databaseBackups,
      },
    },
  };
  const output = await mkdtemp(join(tmpdir(), "kore-render-canary-"));
  try {
    await platformRender(repository, runner, output, { offline: true });
    const files = await readdir(output);
    const texts = await Promise.all(
      files.map((file) => readFile(join(output, file), "utf8")),
    );
    const canary = files.includes(canaryFile)
      ? await readFile(join(output, canaryFile), "utf8")
      : undefined;
    return { files, texts, canary };
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

test("the nonprod render writes no kore-platform-canary file while database-backups is off", async () => {
  const { files } = await renderOffline("nonprod", false);
  assert.ok(!files.includes(canaryFile), `${canaryFile} is absent`);
});

test("the prod render writes no kore-platform-canary file while database-backups is off", async () => {
  const { files } = await renderOffline("prod", false);
  assert.ok(!files.includes(canaryFile), `${canaryFile} is absent`);
});

test("the nonprod render writes no Job object while database-backups is off, so the canary seed stays dark", async () => {
  const { texts } = await renderOffline("nonprod", false);
  assert.ok(!texts.some((text) => /^kind: Job$/m.test(text)));
});

test("with database-backups on the render writes kore-platform-canary holding the canary-db PostgreSQLInstance", async () => {
  const { canary } = await renderOffline("nonprod", true);
  assert.match(canary ?? "", /^kind: PostgreSQLInstance$/m);
});
