import { beforeEach, expect, test, vi } from "vitest";
import { applicationImageErrors } from "./application-images.js";
import { enrollmentExemptionErrors } from "./enrollment.js";
import { imageTrustErrors, trustedSigners } from "./image-trust.js";
import { featureEnabled } from "./features.js";
import { platformSubjectError } from "./platform-subject.js";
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
vi.mock("./platform-subject.js", () => ({ platformSubjectError: vi.fn() }));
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
  vi.mocked(platformSubjectError).mockReset();
  vi.mocked(platformSubjectError).mockReturnValue(undefined);
  appDeliveryOn(false);
});

test("with app-delivery on, a keyless authority accepts a platform workflow subject the platform-subject check accepts", () => {
  appDeliveryOn(true);
  const trust = { ...keylessTrust, subjects: [release, platformSubject] };
  expect(imageTrustErrors(repositoryWith(trust))).toEqual([]);
  expect(trustedSigners(repositoryWith(trust))).toEqual([
    release,
    platformSubject,
  ]);
  expect(platformSubjectError).toHaveBeenCalledWith(platformSubject);
});

test("with app-delivery on, a keyless authority whose only subject is a platform workflow subject is refused, and the error says to add the release subject", () => {
  appDeliveryOn(true);
  const errors = imageTrustErrors(
    repositoryWith({ ...keylessTrust, subjects: [platformSubject] }),
  );
  expect(errors).toEqual([
    "image trust: keyless needs a release workflow subject (the exact release workflow on a release tag, https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z) in subjects; add it. A platform workflow subject is not the release identity, so a list with only platform subjects leaves Policy Controller no identity to render",
  ]);
});

test("with app-delivery on, the reason the platform-subject check gives reaches the error under the trust setting", () => {
  appDeliveryOn(true);
  vi.mocked(platformSubjectError).mockReturnValue("reason text from the check");
  const errors = imageTrustErrors(
    repositoryWith({ ...keylessTrust, subjects: [platformSubject] }),
  );
  expect(errors).toEqual([
    "image trust: reason text from the check",
    expect.stringContaining("keyless needs a release workflow subject"),
  ]);
});

test("with app-delivery off, the platform-subject check is never consulted, and the platform SHA subject is refused as on main", () => {
  appDeliveryOn(false);
  const errors = imageTrustErrors(
    repositoryWith({ ...keylessTrust, subjects: [platformSubject] }),
  );
  expect(platformSubjectError).not.toHaveBeenCalled();
  expect(errors).toEqual([
    `image trust: subject ${platformSubject} must be the exact corekraft/kore release workflow on a release tag (https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z); wildcards, branches, and pull requests are not allowed`,
    expect.stringContaining("keyless needs a release workflow subject"),
  ]);
});
