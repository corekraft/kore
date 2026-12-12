import { expect, test, vi } from "vitest";
import { appImageGhcrPullValues } from "./golden-path-delivery-app-references.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");

function repository(features: Record<string, boolean>) {
  const base = fakeRepository();
  return {
    ...base,
    environment: { ...base.environment, name: "nonprod", features },
  };
}

test("with app-image-ghcr-pull and app-delivery on the values carry appImageGhcrPull, so each Application pulls from ghcr.io", () => {
  expect(
    appImageGhcrPullValues(
      repository({ "app-delivery": true, "app-image-ghcr-pull": true }),
    ),
  ).toEqual({ appImageGhcrPull: true });
});

test("with app-image-ghcr-pull off the values carry no appImageGhcrPull, so the flag-off render is unchanged", () => {
  expect(
    appImageGhcrPullValues(
      repository({ "app-delivery": true, "app-image-ghcr-pull": false }),
    ),
  ).toEqual({});
});

test("with no app-image-ghcr-pull entry the values carry no appImageGhcrPull", () => {
  expect(appImageGhcrPullValues(repository({}))).toEqual({});
});

test("app-image-ghcr-pull on while app-delivery is off is refused, naming the flag to turn on", () => {
  expect(() =>
    appImageGhcrPullValues(
      repository({ "app-delivery": false, "app-image-ghcr-pull": true }),
    ),
  ).toThrow(
    "app-image-ghcr-pull is on in nonprod but app-delivery is off, so no release file reaches the workload; turn app-delivery on in the nonprod overlay, or turn app-image-ghcr-pull off",
  );
});
