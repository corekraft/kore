import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { render, valid } from "./canary-prober-chart-support.js";
import {
  dockerfile,
  entrypointOf,
  ingestUrl,
  publisherOn,
  uptimeJob,
  userIdOf,
} from "./canary-prober-uptime-publisher-support.js";

test("the chart's container and the image's Dockerfile agree: the image's ENTRYPOINT runs the harness cockpit uptime subcommand, and the chart overrides it with nothing", async () => {
  expect(entrypointOf(await dockerfile())).toEqual([
    "/nodejs/bin/node",
    "/app/harness.mjs",
    "cockpit",
    "uptime",
  ]);
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).not.toMatch(/^\s+command:/m);
  expect(job).not.toMatch(/^\s+args:/m);
});

test("the publisher pod runs as the user its image declares, so the chart does not override the Dockerfile's USER", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain(`runAsUser: ${userIdOf(await dockerfile())}`);
  expect(job).not.toContain("runAsUser: 65534");
});

test("the uptime publisher image example names kore-uptime-publisher, the image the release builds, in the schema and in the refusals", async () => {
  const schema = await readFile(
    join(await findRoot(), "infra/charts/canary-prober/values.schema.json"),
    "utf8",
  );
  expect(schema).toContain(
    "ghcr.io/corekraft/kore/kore-uptime-publisher@sha256:<64 hex digits>",
  );
  expect(schema).not.toContain("kore/uptime-publisher@");
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      `uptimePublisher.ingestUrl=${ingestUrl}`,
    ),
  ).rejects.toThrow(
    /for example ghcr\.io\/corekraft\/kore\/kore-uptime-publisher@sha256:<64 hex digits>/,
  );
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      "uptimePublisher.image=ghcr.io/corekraft/kore/kore-uptime-publisher:v1",
      "--set",
      `uptimePublisher.ingestUrl=${ingestUrl}`,
    ),
  ).rejects.toThrow(
    /for example ghcr\.io\/corekraft\/kore\/kore-uptime-publisher@sha256:<64 hex digits>/,
  );
});
