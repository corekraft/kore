import { beforeEach, expect, test, vi } from "vitest";
import { applicationImageErrors } from "./application-images.js";
import { enrollmentExemptionErrors } from "./enrollment.js";
import { imageTrustErrors, trustedSigners } from "./image-trust.js";
import { featureEnabled } from "./features.js";
import { registryPlan, type RegistryPlan } from "./registry-address.js";
import {
  fakeCatalog,
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
  fakeSeeds,
} from "./config-support.js";
import type { Repository } from "./types.js";

vi.mock("./enrollment.js", () => ({ enrollmentExemptionErrors: vi.fn() }));
vi.mock("./application-images.js", () => ({ applicationImageErrors: vi.fn() }));
vi.mock("./registry-address.js", () => ({ registryPlan: vi.fn() }));
vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  appDeliveryFlag: "app-delivery",
  goldenPathTemplateAdmissionFlag: "golden-path-template-admission",
}));

const release =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const platformSha = "0123456789abcdef0123456789abcdef01234567";
const platformSubject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${platformSha}`;
const keylessTrust = {
  type: "keyless",
  mode: "warn",
  issuer: "https://token.actions.githubusercontent.com",
  subjects: [release],
};

function repositoryWith(trust: Record<string, unknown>): Repository {
  return fakeRepository({
    environment: fakeEnvironment({ name: "local", provider: "k3d" }),
    catalog: fakeCatalog([
      fakeComponent({ name: "kore-image-policy" }),
      fakeComponent({ name: "policy-controller", namespace: "cosign-system" }),
    ]),
    seeds: fakeSeeds([]),
    imageTrustValues: { trust },
  });
}

function appDeliveryOn(on: boolean): void {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => on && flag === "app-delivery",
  );
}

beforeEach(() => {
  vi.mocked(enrollmentExemptionErrors).mockReturnValue([]);
  vi.mocked(applicationImageErrors).mockReturnValue([]);
  vi.mocked(registryPlan).mockReturnValue({
    address: "registry.example:5000",
  } as RegistryPlan);
  appDeliveryOn(false);
});

test("with app-delivery on, a keyless authority accepts the exact platform workflow SHA subject", () => {
  appDeliveryOn(true);
  const trust = { ...keylessTrust, subjects: [release, platformSubject] };
  expect(imageTrustErrors(repositoryWith(trust))).toEqual([]);
  expect(trustedSigners(repositoryWith(trust))).toEqual([
    release,
    platformSubject,
  ]);
});

test("with app-delivery on, a platform subject with a wildcard, a branch ref or a short SHA is refused with its reason", () => {
  appDeliveryOn(true);
  const cases: [string, RegExp][] = [
    [platformSubject.replace(platformSha, "*"), /wildcard/],
    [platformSubject.replace(platformSha, "refs/heads/main"), /branch ref/],
    [platformSubject.replace(platformSha, "0123456"), /40-character/],
  ];
  for (const [subject, reason] of cases) {
    const errors = imageTrustErrors(
      repositoryWith({ ...keylessTrust, subjects: [subject] }),
    );
    expect(errors.join("\n")).toMatch(reason);
  }
});

test("with app-delivery off, the platform SHA subject is refused as on main, so nothing changes", () => {
  appDeliveryOn(false);
  const errors = imageTrustErrors(
    repositoryWith({ ...keylessTrust, subjects: [platformSubject] }),
  );
  expect(errors).toEqual([
    `image trust: subject ${platformSubject} must be the exact corekraft/kore release workflow on a release tag (https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z); wildcards, branches, and pull requests are not allowed`,
  ]);
});
