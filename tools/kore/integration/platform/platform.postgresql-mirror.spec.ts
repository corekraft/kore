import assert from "node:assert/strict";
import { test } from "vitest";
import {
  chart,
  databaseRoutes,
  inlineTemplate,
  kind,
  renderStep,
} from "./platform.postgresql-chart-support.js";

const mirror = "mirror.kore.internal/platform";

const images = [
  {
    version: 16,
    tag: "16.4",
    digest: "99be063781d171d3971089b49c992706bdab9ccbd2b57cdf126c7542773aedfe",
  },
  {
    version: 17,
    tag: "17.4",
    digest: "3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9",
  },
  {
    version: 18,
    tag: "18.4",
    digest: "6138f19539304b585c6cafd1af82ca407f184139459a8e06f0880df4556d3588",
  },
];

const compositions = [
  { name: "the composition that database-routes turns off", set: [] },
  { name: "the database-routes composition", set: databaseRoutes },
];

async function renderImageName(
  set: string[],
  version: number,
): Promise<string> {
  const template = inlineTemplate(
    await chart(...set),
    "compose-cloudnative-pg",
  );
  const cluster = kind(await renderStep(template, version), "Cluster") ?? "";
  const match = /^\s*imageName: (\S+)$/m.exec(cluster);
  assert.ok(match, "the Cluster names an imageName");
  return match[1]!;
}

for (const composition of compositions) {
  for (const image of images) {
    test(`with no mirror repository ${composition.name} names the upstream image for Postgres ${image.version}`, async () => {
      assert.equal(
        await renderImageName(composition.set, image.version),
        `ghcr.io/cloudnative-pg/postgresql:${image.tag}@sha256:${image.digest}`,
      );
    });
  }

  test(`with a mirror repository ${composition.name} names the mirror image for Postgres 16, 17 and 18, with the same tag and digest`, async () => {
    const set = [
      ...composition.set,
      "--set-string",
      `platform.mirror.repository=${mirror}`,
    ];
    for (const image of images) {
      assert.equal(
        await renderImageName(set, image.version),
        `${mirror}/cnpg-postgresql-${image.version}:${image.tag}@sha256:${image.digest}`,
      );
    }
  });
}
