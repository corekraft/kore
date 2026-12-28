import { beforeEach, expect, test, vi } from "vitest";
import { applicationImageErrors } from "./application-images.js";
import { enrollmentExemptionErrors } from "./enrollment.js";
import {
  imageTrustErrors,
  localSigner,
  trustedAppSubjects,
  trustedSigners,
} from "./image-trust.js";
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
vi.mock("./application-images.js", () => ({
  applicationImageErrors: vi.fn(),
  goldenPathAppImagesErrors: vi.fn(() => []),
}));
vi.mock("./registry-address.js", () => ({ registryPlan: vi.fn() }));
vi.mock("./platform-subject.js", () => ({ platformSubjectError: vi.fn() }));
vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  appImageTrustFlag: "app-image-trust",
  goldenPathTemplateAdmissionFlag: "golden-path-template-admission",
}));

const release =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const appSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@0123456789abcdef0123456789abcdef01234567";
const localAppSigner =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const localAppSignerBlock = {
  trust: {
    type: "keyless",
    issuer: "https://token.actions.githubusercontent.com",
    subjects: [localAppSigner],
  },
};
const keylessTrust = {
  type: "keyless",
  mode: "warn",
  issuer: "https://token.actions.githubusercontent.com",
  subjects: [release],
};
const localKeyTrust = {
  type: "key",
  mode: "enforce",
  keyRef: { name: "kore-local-signing-pub", namespace: "cosign-system" },
};

function repositoryWith(
  trust: Record<string, unknown>,
  options: { environment?: string; appSigners?: unknown } = {},
): Repository {
  return fakeRepository({
    environment: fakeEnvironment({
      name: options.environment ?? "local",
      provider: "k3d",
    }),
    catalog: fakeCatalog([
      fakeComponent({ name: "kore-image-policy" }),
      fakeComponent({ name: "policy-controller", namespace: "cosign-system" }),
    ]),
    seeds: fakeSeeds([]),
    imageTrustValues: {
      trust,
      ...(options.appSigners === undefined
        ? {}
        : { appSigners: options.appSigners }),
    },
  });
}

function flagsOn(...flags: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    flags.includes(flag),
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
  flagsOn();
});

test("with app-image-trust off, a well-formed app subject passes validation and nothing trusts it", () => {
  const repository = repositoryWith({
    ...keylessTrust,
    appSubjects: [appSubject],
  });
  expect(imageTrustErrors(repository)).toEqual([]);
  expect(trustedAppSubjects(repository)).toEqual([]);
  expect(trustedSigners(repository)).toEqual([release]);
  expect(platformSubjectError).toHaveBeenCalledWith(appSubject);
});

test("with app-image-trust on, the app subject reader lists the app subjects and the platform signers never do", () => {
  flagsOn("app-image-trust");
  const repository = repositoryWith(
    {
      ...keylessTrust,
      appSubjects: [appSubject],
    },
    { environment: "nonprod" },
  );
  expect(imageTrustErrors(repository)).toEqual([]);
  expect(trustedAppSubjects(repository)).toEqual([appSubject]);
  expect(trustedSigners(repository)).toEqual([release]);
  const local = repositoryWith(localKeyTrust, {
    appSigners: localAppSignerBlock,
  });
  expect(imageTrustErrors(local)).toEqual([]);
  expect(trustedAppSubjects(local)).toEqual([localAppSigner]);
  expect(trustedSigners(local)).toEqual([localSigner]);
  expect(trustedSigners(local)).not.toContain(localAppSigner);
});

test("with app-image-trust off, the local app signer block lists nothing", () => {
  flagsOn();
  const local = repositoryWith(localKeyTrust, {
    appSigners: localAppSignerBlock,
  });
  expect(trustedAppSubjects(local)).toEqual([]);
});

test.each(["nonprod", "prod", "vps"])(
  "with app-image-trust on, %s reads only its own trust.appSubjects, never the local app signer block",
  (name) => {
    flagsOn("app-image-trust");
    const repository = repositoryWith(
      { ...keylessTrust, appSubjects: [appSubject] },
      { environment: name, appSigners: localAppSignerBlock },
    );
    expect(trustedAppSubjects(repository)).toEqual([appSubject]);
  },
);

test("app-delivery does not gate app subjects: on alone, nothing trusts them", () => {
  flagsOn("app-delivery");
  const repository = repositoryWith({
    ...keylessTrust,
    appSubjects: [appSubject],
  });
  expect(trustedAppSubjects(repository)).toEqual([]);
});

test.each([[[]], [["app-image-trust"]]])(
  "a malformed app subject fails with the flags %j on, with the reason under appSubjects",
  (flags) => {
    flagsOn(...flags);
    vi.mocked(platformSubjectError).mockReturnValue("reason from the check");
    const errors = imageTrustErrors(
      repositoryWith({ ...keylessTrust, appSubjects: ["bad"] }),
    );
    expect(errors).toEqual(["image trust: appSubjects: reason from the check"]);
  },
);

test("appSubjects that is not a list is refused", () => {
  const errors = imageTrustErrors(
    repositoryWith({ ...keylessTrust, appSubjects: appSubject }),
  );
  expect(errors).toEqual([
    "image trust: appSubjects must be a list of exact app images workflow subjects",
  ]);
});

test("with app-image-trust on, trust.subjects still takes release subjects only", () => {
  flagsOn("app-image-trust");
  const errors = imageTrustErrors(
    repositoryWith({ ...keylessTrust, subjects: [release, appSubject] }),
  );
  expect(errors).toEqual([
    `image trust: subject ${appSubject} must be the exact corekraft/kore release workflow on a release tag (https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z); wildcards, branches, and pull requests are not allowed`,
  ]);
  expect(platformSubjectError).not.toHaveBeenCalled();
});

test("a key authority with appSubjects is refused, and its app subjects are never trusted", () => {
  flagsOn("app-image-trust");
  const repository = repositoryWith({
    type: "key",
    mode: "warn",
    keyRef: { name: "kore-local-signing-pub", namespace: "cosign-system" },
    appSubjects: [appSubject],
  });
  expect(imageTrustErrors(repository)).toEqual([
    "image trust: appSubjects needs a keyless authority; remove it, or set trust.type keyless",
  ]);
  expect(trustedAppSubjects(repository)).toEqual([]);
});

test("with app-image-trust on and no appSubjects, the reader lists nothing", () => {
  flagsOn("app-image-trust");
  expect(trustedAppSubjects(repositoryWith(keylessTrust))).toEqual([]);
});
