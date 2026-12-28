import { beforeEach, expect, test, vi } from "vitest";
import { applicationImageErrors } from "./application-images.js";
import { enrollmentExemptionErrors } from "./enrollment.js";
import { imageTrustErrors } from "./image-trust.js";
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

const githubIssuer = "https://token.actions.githubusercontent.com";
const release =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const appSigner =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const localKeyTrust = {
  type: "key",
  mode: "enforce",
  keyRef: { name: "kore-local-signing-pub", namespace: "cosign-system" },
};
const keylessTrust = {
  type: "keyless",
  mode: "warn",
  issuer: githubIssuer,
  subjects: [release],
};
const appSignerBlock = {
  trust: { type: "keyless", issuer: githubIssuer, subjects: [appSigner] },
};

function repositoryFor(
  name: string,
  values: Record<string, unknown>,
): Repository {
  return fakeRepository({
    environment: fakeEnvironment({
      name,
      provider: name === "local" ? "k3d" : "managed",
    }),
    catalog: fakeCatalog([
      fakeComponent({ name: "kore-image-policy" }),
      fakeComponent({ name: "policy-controller", namespace: "cosign-system" }),
    ]),
    seeds: fakeSeeds([]),
    imageTrustValues: values,
  });
}

beforeEach(() => {
  vi.mocked(enrollmentExemptionErrors).mockReturnValue([]);
  vi.mocked(applicationImageErrors).mockReturnValue([]);
  vi.mocked(registryPlan).mockReturnValue({
    address: "registry.example:5000",
  } as RegistryPlan);
});

test("the local environment accepts one app signer block that names the app images workflow at its 40 hex commit", () => {
  const repository = repositoryFor("local", {
    trust: localKeyTrust,
    appSigners: appSignerBlock,
  });
  expect(imageTrustErrors(repository)).toEqual([]);
});

test.each(["nonprod", "prod", "vps"])(
  "the %s environment refuses the appSigners block, because only local reads it",
  (name) => {
    const errors = imageTrustErrors(
      repositoryFor(name, {
        trust: keylessTrust,
        appSigners: appSignerBlock,
      }),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(new RegExp(`appSigners.*${name}`));
    expect(errors[0]).toMatch(/only the local environment/);
  },
);

test("a local app signer whose subject has 39 hex characters is refused, and the error names the 40 hex rule", () => {
  const shortSubject = `${appSigner.slice(0, -1)}`;
  const errors = imageTrustErrors(
    repositoryFor("local", {
      trust: localKeyTrust,
      appSigners: {
        trust: {
          type: "keyless",
          issuer: githubIssuer,
          subjects: [shortSubject],
        },
      },
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/40 lowercase hex/);
});

test("a local app signer whose subject names a branch is refused, because a branch can move", () => {
  const errors = imageTrustErrors(
    repositoryFor("local", {
      trust: localKeyTrust,
      appSigners: {
        trust: {
          type: "keyless",
          issuer: githubIssuer,
          subjects: [
            "https://github.com/corekraft/kore/.github/workflows/app-images.yml@refs/heads/main",
          ],
        },
      },
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/branch ref/);
});

test("a local app signer block with an issuer other than the GitHub issuer is refused", () => {
  const errors = imageTrustErrors(
    repositoryFor("local", {
      trust: localKeyTrust,
      appSigners: {
        trust: {
          type: "keyless",
          issuer: "https://accounts.example.com",
          subjects: [appSigner],
        },
      },
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(
    /issuer must be https:\/\/token\.actions\.githubusercontent\.com/,
  );
});

test("a local app signer block that is not keyless is refused, because it names identities only", () => {
  const errors = imageTrustErrors(
    repositoryFor("local", {
      trust: localKeyTrust,
      appSigners: {
        trust: { type: "key", issuer: githubIssuer, subjects: [appSigner] },
      },
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/type must be keyless/);
});

test("a local app signer block that holds a field beyond type, issuer and subjects is refused", () => {
  const errors = imageTrustErrors(
    repositoryFor("local", {
      trust: localKeyTrust,
      appSigners: {
        trust: {
          type: "keyless",
          issuer: githubIssuer,
          subjects: [appSigner],
          mode: "enforce",
        },
      },
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/only type, issuer and subjects/);
});
