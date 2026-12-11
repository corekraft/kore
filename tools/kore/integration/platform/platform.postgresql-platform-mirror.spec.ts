import assert from "node:assert/strict";
import { test } from "vitest";
import { chart } from "./platform.postgresql-chart-support.js";

const mirror = "ghcr.io/corekraft/kore/mirror";

test("with a platform mirror the composition takes the PostgreSQL 16, 17 and 18 images from the mirror, so the chart renders each from it", async () => {
  const rendered = await chart(
    "--set-string",
    `platform.mirror.repository=${mirror}`,
  );
  for (const version of ["16", "17", "18"]) {
    assert.ok(
      rendered.includes(`${mirror}/cnpg-postgresql-${version}:${version}.`),
      `PostgreSQL ${version} is taken from the mirror`,
    );
  }
});
