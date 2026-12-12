import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRepository } from "../dist/src/config/index.js";
import { ProcessRunner } from "../dist/src/runtime/index.js";
import {
  baselineEnvironments,
  renderBaselineHash,
} from "../dist/integration/platform/render-baseline-support.js";

const runner = new ProcessRunner();

try {
  const local = await loadRepository("local");
  const head = await runner.run("git", ["rev-parse", "HEAD"], {
    capture: true,
    cwd: local.root,
  });
  const commit = head.stdout.trim();
  for (const environment of baselineEnvironments) {
    const repository = await loadRepository(environment);
    const directory = await mkdtemp(join(tmpdir(), "kore-render-baseline-"));
    try {
      const hash = await renderBaselineHash(
        repository,
        runner,
        commit,
        directory,
      );
      console.log(`${environment} ${hash}`);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
