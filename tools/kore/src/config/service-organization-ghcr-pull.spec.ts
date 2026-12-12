import { expect, test, vi } from "vitest";
import { ghcrPullReleaseErrors } from "./service-organization.js";

vi.mock("node:fs/promises");
vi.mock("./organization-records.js");
vi.mock("./service-registrations.js");

const checkout = {
  name: "checkout",
  file: "infra/environments/nonprod/services/checkout.json",
};

function errors(ghcrPull: boolean, released: string[]) {
  return ghcrPullReleaseErrors({
    environment: "nonprod",
    ghcrPull,
    services: [checkout],
    releaseServices: new Set(released),
  });
}

test("a service with no release file is refused while app-image-ghcr-pull is on, naming the file to publish", () => {
  expect(errors(true, [])).toEqual([
    "infra/environments/nonprod/services/checkout.json: app-image-ghcr-pull is on, so checkout must have infra/environments/nonprod/services/checkout.release.json naming the digest of each component; publish the release, or turn app-image-ghcr-pull off",
  ]);
});

test("a service with a release file passes while app-image-ghcr-pull is on", () => {
  expect(errors(true, ["checkout"])).toEqual([]);
});

test("a service with no release file passes while app-image-ghcr-pull is off", () => {
  expect(errors(false, [])).toEqual([]);
});
