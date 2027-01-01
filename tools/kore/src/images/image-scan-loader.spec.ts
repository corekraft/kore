import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const loaderPath = fileURLToPath(
  new URL("./image-scan-loader.ts", import.meta.url),
);
const imagesDir = dirname(loaderPath);

const importScript =
  "import { parseImageScanIgnore } from './image-scan-ignore.js'; console.log(typeof parseImageScanIgnore);";

function runLoader() {
  return spawnSync(
    process.execPath,
    ["--import", loaderPath, "--input-type=module", "--eval", importScript],
    { cwd: imagesDir, encoding: "utf8" },
  );
}

test("loads a scan module by .js specifier", () => {
  const result = runLoader();
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe("function\n");
});
