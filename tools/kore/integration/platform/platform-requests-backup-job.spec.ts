import { expect, test } from "vitest";
import { enabledComponents, nodeCount } from "../../src/config/index.js";
import { helmRenderer, platformRequests } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const platformConfig = "kore-platform-config";

async function reserveOf(on: boolean) {
  const repository = await vpsRepository(on, copyFacts);
  const components = enabledComponents(repository).filter(
    (component) => component.name === platformConfig,
  );
  const requests = await platformRequests(
    components,
    nodeCount(repository.environment),
    helmRenderer(repository, new ProcessRunner()),
  );
  return { components, requests };
}

test("with database-backups on, the platform reserve counts the backup CronJob's pod and the watcher's pod at their requests, and names nothing missing for them", async () => {
  const on = await reserveOf(true);
  const off = await reserveOf(false);
  expect(on.components.map((component) => component.name)).toEqual([
    platformConfig,
  ]);
  expect(on.requests.missing).toEqual(off.requests.missing);
  expect({
    cpuMillis: on.requests.requests.cpuMillis - off.requests.requests.cpuMillis,
    memoryMiB: on.requests.requests.memoryMiB - off.requests.requests.memoryMiB,
  }).toEqual({ cpuMillis: 260, memoryMiB: 480 });
});
