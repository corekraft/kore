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

async function validatePlatformChartFiles(
  files: Record<string, string>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "portability-"));
  try {
    await writeFiles(root, {
      "apps/example/charts/resources/Chart.yaml": "name: resources\n",
      "apps/example/charts/resources/templates/configmap.yaml":
        "kind: ConfigMap\n",
      "apps/example/charts/workload/Chart.yaml": "name: workload\n",
      "apps/example/charts/workload/templates/deployment.yaml":
        "kind: Deployment\n",
      "infra/charts/platform-substrate/Chart.yaml":
        "name: platform-substrate\n",
      ...files,
    });
    const repository: Repository = {
      ...(await loadRepository("local", undefined, flagOn)),
      root,
    };
    await validatePortability(repository, rendersNothing);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("portability passes a comment in a .yaml file below a chart's upstream folder while the flag is on", async () => {
  await assert.doesNotReject(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/atelet.yaml":
        "# GKE taints the nodes it creates\nkind: DaemonSet\n",
    }),
  );
});

test("portability refuses a vendor name in a value of a .yaml file below a chart's upstream folder while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/atelet.yaml":
        "image: rancher/k3s:v1\n",
    }),
    /platform-substrate: provider-specific reference k3s in .*platform-substrate\/upstream\/manifests\/atelet\.yaml; move provider names into the environment overlay/,
  );
});

test("portability refuses a storage class named local-path in a value of a .yaml file below a chart's upstream folder while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/claim.yaml":
        "kind: PersistentVolumeClaim\nspec:\n  storageClassName: local-path\n",
    }),
    /platform-substrate: provider-specific reference storageClassName: local-path in .*platform-substrate\/upstream\/manifests\/claim\.yaml/,
  );
});

test("portability refuses a vendor name on a # line inside a block text of a .yaml file below a chart's upstream folder while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/atelet.yaml":
        "data:\n  script: |\n    # GKE note\n    echo ready\n",
    }),
    /platform-substrate: provider-specific reference GKE in .*platform-substrate\/upstream\/manifests\/atelet\.yaml/,
  );
});

test("portability refuses a comment in a file below a chart's upstream folder that is not a .yaml or .yml file while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/README.md": "# GKE notes\n",
    }),
    /platform-substrate: provider-specific reference GKE in .*platform-substrate\/upstream\/README\.md/,
  );
});

test("portability scans a .yaml file below a chart's upstream folder whole when it does not parse, so its comment is refused while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/broken.yaml":
        "# GKE\nkey: [unclosed\n",
    }),
    /platform-substrate: provider-specific reference GKE in .*platform-substrate\/upstream\/manifests\/broken\.yaml/,
  );
});

test("portability scans a .yaml file below a chart's upstream folder whole when an alias has no anchor, so its comment is refused while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/alias.yaml":
        "# GKE\na: *nope\n",
    }),
    /platform-substrate: provider-specific reference GKE in .*platform-substrate\/upstream\/manifests\/alias\.yaml/,
  );
});

test('portability refuses a vendor name in a value whose keys 1 and "1" would merge, below a chart\'s upstream folder while the flag is on', async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/keys.yaml":
        '# note\n1: gke\n"1": ok\n',
    }),
    /platform-substrate: provider-specific reference gke in .*platform-substrate\/upstream\/manifests\/keys\.yaml/,
  );
});

test("portability refuses a vendor name behind an unknown tag, below a chart's upstream folder while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/tag.yaml":
        "# note\na: !gke x\n",
    }),
    /platform-substrate: provider-specific reference gke in .*platform-substrate\/upstream\/manifests\/tag\.yaml/,
  );
});

test("portability refuses a vendor name in an anchor name, below a chart's upstream folder while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/anchor.yaml":
        "# note\na: &gke x\nb: *gke\n",
    }),
    /platform-substrate: provider-specific reference gke in .*platform-substrate\/upstream\/manifests\/anchor\.yaml/,
  );
});

test("portability refuses a vendor name in a quoted value that starts with #, below a chart's upstream folder while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/upstream/manifests/quoted.yaml":
        '# note\na: "# gke"\n',
    }),
    /platform-substrate: provider-specific reference gke in .*platform-substrate\/upstream\/manifests\/quoted\.yaml/,
  );
});

test("portability refuses a vendor name in a comment of a template of a Kore chart while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/templates/crd.yaml":
        "# runs on GKE\nkind: ConfigMap\n",
    }),
    /platform-substrate: provider-specific reference GKE in .*platform-substrate\/templates\/crd\.yaml; move provider names into the environment overlay/,
  );
});

const upstreamMap =
  "infra/charts/platform-substrate/upstream/manifests/map.yaml";

function textUnder(key: string, line: string): string {
  return `kind: ConfigMap\ndata:\n  ${key}: |\n    ${line}\n    kind: Bootstrap\n`;
}

test.each(["envoy.yaml", "envoy.yml"])(
  "portability passes a comment in a text under the key %s of a .yaml file below a chart's upstream folder while the flag is on",
  async (key) => {
    await assert.doesNotReject(
      validatePlatformChartFiles({
        [upstreamMap]: textUnder(key, "# GKE metadata address"),
      }),
    );
  },
);

test.each([
  ["a value of a text under the key envoy.yaml", "envoy.yaml", "name: gke"],
  ["a value of a text under the key script.sh", "script.sh", "echo gke"],
  ["a comment of a text under the key script.sh", "script.sh", "# gke"],
  [
    "a comment of a text under envoy.yaml that does not parse",
    "envoy.yaml",
    "# gke\n    key: [unclosed",
  ],
  [
    "a comment of a text two levels deep",
    "outer.yaml",
    "inner.yaml: |\n      # gke",
  ],
])(
  "portability refuses a vendor name in %s, below a chart's upstream folder while the flag is on",
  async (_where, key, line) => {
    await assert.rejects(
      validatePlatformChartFiles({ [upstreamMap]: textUnder(key, line) }),
      /platform-substrate: provider-specific reference gke in .*platform-substrate\/upstream\/manifests\/map\.yaml/,
    );
  },
);

test("portability refuses a comment in a text under the key envoy.yaml of a template of a Kore chart while the flag is on", async () => {
  await assert.rejects(
    validatePlatformChartFiles({
      "infra/charts/platform-substrate/templates/map.yaml": textUnder(
        "envoy.yaml",
        "# gke",
      ),
    }),
    /platform-substrate: provider-specific reference gke in .*platform-substrate\/templates\/map\.yaml/,
  );
});
