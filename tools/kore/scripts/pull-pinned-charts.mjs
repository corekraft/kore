import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { componentVersion, loadRepository } from "../dist/src/config/index.js";
import {
  ociChartPins,
  pullPinnedCharts,
} from "../dist/src/platform/chart-cache.js";
import { ProcessRunner } from "../dist/src/runtime/index.js";

const directory = process.argv[2];
if (directory === undefined || directory === "") {
  console.error("usage: npm run charts:pull -- <chart cache directory>");
  process.exit(2);
}

const repository = await loadRepository("local");
const pins = ociChartPins(repository.catalog.components, (component) =>
  componentVersion(repository, component),
);
const target = resolve(directory);
await mkdir(target, { recursive: true });
try {
  await pullPinnedCharts(new ProcessRunner(), pins, target);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
console.log(`${pins.length} pinned charts are in ${target}`);
