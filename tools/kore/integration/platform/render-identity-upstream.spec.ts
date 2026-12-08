import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import { platformRender } from "../../src/testing/index.js";

async function renderGrafana(output: string, password: string): Promise<void> {
  const base = await loadRepository("local");
  const grafana = base.catalog.components.find(
    ({ kind, name }) => kind === "helm" && name === "grafana",
  )!;
  const repository = {
    ...base,
    catalog: {
      ...base.catalog,
      components: [{ ...grafana, dependencies: [] }],
    },
  };
  await platformRender(repository, new ProcessRunner(), output, {
    offline: true,
    throwawayAdminPassword: password,
  });
}

async function contentsOf(dir: string): Promise<Record<string, string>> {
  const names = (await readdir(dir)).sort();
  const entries = await Promise.all(
    names.map(
      async (name) => [name, await readFile(join(dir, name), "utf8")] as const,
    ),
  );
  return Object.fromEntries(entries);
}

test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1")(
  "two offline renders of the grafana component, given one throwaway admin password, write the same file, byte for byte",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "kore-render-identity-"));
    const password = randomBytes(32).toString("base64url");
    try {
      await renderGrafana(join(root, "first"), password);
      await renderGrafana(join(root, "second"), password);

      const first = await contentsOf(join(root, "first"));
      assert.deepEqual(Object.keys(first), ["grafana.yaml"]);
      assert.deepEqual(await contentsOf(join(root, "second")), first);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  120_000,
);
