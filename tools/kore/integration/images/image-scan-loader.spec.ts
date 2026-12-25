import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";

const imagesDir = fileURLToPath(new URL("../../src/images/", import.meta.url));
const scanSource = [
  "image-scan-arguments.ts",
  "image-scan-budget.ts",
  "image-scan-run.ts",
  "image-scan-runner.ts",
  "image-scan-spawn.ts",
  "image-scan-judge.ts",
  "image-scan-ignore.ts",
  "image-scan-loader.mjs",
];

let root: string | undefined;

afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true });
  }
  root = undefined;
});

function copyScanSourceWithoutDependencies(): string {
  root = mkdtempSync(join(tmpdir(), "image-scan-loader-"));
  const kore = join(root, "tools/kore");
  const images = join(kore, "src/images");
  mkdirSync(images, { recursive: true });
  writeFileSync(join(kore, "package.json"), '{"type":"module"}\n');
  for (const file of scanSource) {
    copyFileSync(join(imagesDir, file), join(images, file));
  }
  mkdirSync(join(root, "infra/catalog"), { recursive: true });
  writeFileSync(
    join(root, "infra/catalog/image-scan-ignore.json"),
    '{"entries":[]}\n',
  );
  return root;
}

test("runs the scan source with no node_modules folder, mapping each .js import to its .ts file", () => {
  const dir = copyScanSourceWithoutDependencies();
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      join(dir, "tools/kore/src/images/image-scan-loader.mjs"),
      join(dir, "tools/kore/src/images/image-scan-run.ts"),
      "--target",
      "reference=ghcr.io/corekraft/kore/reference:v1",
      "--out",
      join(dir, "out"),
    ],
    { cwd: dir, encoding: "utf8", env: { PATH: "" } },
  );
  expect(result.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
  expect(result.stdout).toContain("reference: scan failed: tool missing");
  expect(result.status).toBe(1);
});

test("refuses to start the scan source without the loader, because each .js import has no file", () => {
  const dir = copyScanSourceWithoutDependencies();
  const result = spawnSync(
    process.execPath,
    [join(dir, "tools/kore/src/images/image-scan-run.ts"), "--target", "a=b:c"],
    { cwd: dir, encoding: "utf8", env: { PATH: "" } },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("ERR_MODULE_NOT_FOUND");
});
