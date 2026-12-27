import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, test } from "vitest";

const refusal =
  "Cannot check portability of an upstream chart file: the package yaml is not installed. Run npm ci in tools/kore, then run the command again.";

const script = `const [moduleUrl, root] = process.argv.slice(2);
const { validatePortability } = await import(moduleUrl);
const repository = {
  root,
  environment: { name: "local", features: { "platform-chart-portability": true } },
};
const runner = { run: async () => ({ stdout: "", stderr: "", code: 0 }) };
try {
  await validatePortability(repository, runner);
  console.log("portability passed");
} catch (error) {
  console.error(error.message);
  process.exit(3);
}
`;

const fixture = {
  "repo/apps/example/charts/resources/Chart.yaml": "name: resources\n",
  "repo/apps/example/charts/resources/templates/configmap.yaml":
    "kind: ConfigMap\n",
  "repo/apps/example/charts/workload/Chart.yaml": "name: workload\n",
  "repo/apps/example/charts/workload/templates/deployment.yaml":
    "kind: Deployment\n",
  "repo/infra/charts/platform-apis/Chart.yaml": "name: platform-apis\n",
  "repo/infra/charts/platform-apis/upstream/crd.yaml":
    "kind: CustomResourceDefinition\n",
};

let app: string;

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), contents);
  }
}

beforeAll(() => {
  app = mkdtempSync(join(tmpdir(), "portability-yaml-missing-"));
  execFileSync(
    join(process.cwd(), "node_modules/.bin/tsc"),
    [
      "-p",
      "tsconfig.json",
      "--outDir",
      join(app, "dist"),
      "--incremental",
      "false",
    ],
    { cwd: process.cwd(), stdio: "pipe" },
  );
  cpSync(join(process.cwd(), "package.json"), join(app, "package.json"));
  writeFiles(app, { "run.mjs": script, ...fixture });
}, 600_000);

afterAll(() => {
  rmSync(app, { recursive: true, force: true });
});

test("portability refuses an upstream chart file with the npm ci fix when the yaml package is missing, passes no chart, and prints no stack trace", () => {
  const result = spawnSync(
    process.execPath,
    [
      join(app, "run.mjs"),
      pathToFileURL(join(app, "dist/src/diagnostics/index.js")).href,
      join(app, "repo"),
    ],
    { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "" } },
  );
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.ok(result.stderr.includes(refusal), result.stderr);
  assert.doesNotMatch(result.stdout, /portability passed/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
  assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND/);
}, 120_000);
