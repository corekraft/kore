import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { postgresqlImageMirrorErrors } from "./mirror.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
}));

const mirror = "ghcr.io/corekraft/kore/mirror";

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("postgresql-image-mirror on in an environment that names no platformMirror is refused, naming the environment and both ways out", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    postgresqlImageMirrorErrors(fakeEnvironment({ name: "nonprod" })),
  ).toEqual([
    "postgresql-image-mirror is on in environment nonprod, which names no platformMirror: add platformMirror to its overlay, or turn the flag off",
  ]);
});

test("the refusal reads postgresql-image-mirror through featureEnabled for that environment", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const target = fakeEnvironment({ name: "nonprod" });
  postgresqlImageMirrorErrors(target);
  expect(featureEnabled).toHaveBeenCalledWith(
    target,
    "postgresql-image-mirror",
  );
});

test("no refusal while postgresql-image-mirror is off, even with no platformMirror", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    postgresqlImageMirrorErrors(fakeEnvironment({ name: "nonprod" })),
  ).toEqual([]);
});

test("no refusal when the overlay names a platformMirror, with postgresql-image-mirror on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    postgresqlImageMirrorErrors(
      fakeEnvironment({ name: "vps", platformMirror: mirror }),
    ),
  ).toEqual([]);
});
