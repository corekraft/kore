import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { platformMirrorArgs } from "./platform-mirror-args.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
}));

const mirror = "ghcr.io/corekraft/kore/mirror";

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("the PostgreSQL API is handed the platform mirror repository while postgresql-image-mirror is on and the overlay names a platformMirror", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    platformMirrorArgs(
      fakeEnvironment({ platformMirror: mirror }),
      "kore-postgresql-api",
    ),
  ).toEqual(["--set-string", `platform.mirror.repository=${mirror}`]);
  expect(featureEnabled).toHaveBeenCalledWith(
    expect.anything(),
    "postgresql-image-mirror",
  );
});

test("no value is passed while postgresql-image-mirror is off", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    platformMirrorArgs(
      fakeEnvironment({ platformMirror: mirror }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
});

test("no value is passed when the overlay names no platformMirror, even with postgresql-image-mirror on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    platformMirrorArgs(fakeEnvironment({}), "kore-postgresql-api"),
  ).toEqual([]);
});

test("in nonprod with postgresql-image-mirror on, and a fixture overlay that names a platformMirror, the PostgreSQL API is handed the mirror repository", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    platformMirrorArgs(
      fakeEnvironment({ name: "nonprod", platformMirror: mirror }),
      "kore-postgresql-api",
    ),
  ).toEqual(["--set-string", `platform.mirror.repository=${mirror}`]);
});

test("in nonprod with postgresql-image-mirror off, and a fixture overlay that names a platformMirror, no value is passed", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    platformMirrorArgs(
      fakeEnvironment({ name: "nonprod", platformMirror: mirror }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
});

test("no other component takes the mirror repository, not even the PostgreSQL RBAC", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = fakeEnvironment({ platformMirror: mirror });
  expect(platformMirrorArgs(environment, "kore-postgresql-rbac")).toEqual([]);
  expect(platformMirrorArgs(environment, "kore-platform-config")).toEqual([]);
});
