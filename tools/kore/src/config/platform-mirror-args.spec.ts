import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { platformMirrorArgs } from "./platform-mirror-args.js";

const mirror = "ghcr.io/corekraft/kore/mirror";

const environment = (features: Record<string, boolean>) =>
  fakeEnvironment({ features, platformMirror: mirror });

test("the PostgreSQL API is handed the platform mirror repository while postgresql-image-mirror is on and the overlay names a platformMirror", () => {
  expect(
    platformMirrorArgs(
      environment({ "postgresql-image-mirror": true }),
      "kore-postgresql-api",
    ),
  ).toEqual(["--set-string", `platform.mirror.repository=${mirror}`]);
});

test("no value is passed while postgresql-image-mirror is off or absent", () => {
  expect(
    platformMirrorArgs(
      environment({ "postgresql-image-mirror": false }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
  expect(platformMirrorArgs(environment({}), "kore-postgresql-api")).toEqual(
    [],
  );
});

test("no value is passed when the overlay names no platformMirror, even with postgresql-image-mirror on", () => {
  expect(
    platformMirrorArgs(
      fakeEnvironment({ features: { "postgresql-image-mirror": true } }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
});

test("no other component takes the mirror repository, not even the PostgreSQL RBAC", () => {
  const on = environment({ "postgresql-image-mirror": true });
  expect(platformMirrorArgs(on, "kore-postgresql-rbac")).toEqual([]);
  expect(platformMirrorArgs(on, "kore-platform-config")).toEqual([]);
});
