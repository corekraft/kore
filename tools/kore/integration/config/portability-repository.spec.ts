import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import type { Repository } from "../../src/config/index.js";
import { validatePortability } from "../../src/diagnostics/index.js";
import type { Runner } from "../../src/runtime/index.js";

const flagOn = { features: { "platform-chart-portability": true } };
const rendersNothing: Runner = {
  run: async () => ({ stdout: "", stderr: "", code: 0 }),
};

async function writeFiles(
  root: string,
  files: Record<string, string>,
): Promise<void> {
  for (const [path, contents] of Object.entries(files)) {
    const file = join(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
}

test("portability finds no vendor name in the platform charts on main while the platform-chart-portability flag is on", async () => {
  const repository = await loadRepository("local", undefined, flagOn);
  await assert.doesNotReject(validatePortability(repository, rendersNothing));
});

test("portability names the file and the fix for a vendor name in a platform chart while the flag is on", async () => {
  const root = await mkdtemp(join(tmpdir(), "portability-"));
  try {
    await writeFiles(root, {
      "apps/example/charts/resources/Chart.yaml": "name: resources\n",
      "apps/example/charts/resources/templates/configmap.yaml":
        "kind: ConfigMap\n",
      "apps/example/charts/workload/Chart.yaml": "name: workload\n",
      "apps/example/charts/workload/templates/deployment.yaml":
        "kind: Deployment\n",
      "infra/charts/platform-apis/Chart.yaml": "name: platform-apis\n",
      "infra/charts/platform-apis/templates/crd.yaml":
        "image: rancher/k3s:v1\n",
    });
    const repository: Repository = {
      ...(await loadRepository("local", undefined, flagOn)),
      root,
    };
    await assert.rejects(
      validatePortability(repository, rendersNothing),
      /platform-apis: provider-specific reference k3s in .*platform-apis\/templates\/crd\.yaml; move provider names into the environment overlay; Applications use open standards/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
