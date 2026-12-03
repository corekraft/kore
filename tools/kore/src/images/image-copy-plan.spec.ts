import { expect, test } from "vitest";
import {
  artifactsFor,
  attestationArtifact,
  derivedTags,
  parseRelease,
  revertTargetCount,
  type ReleaseComponent,
  type ServiceRelease,
} from "./image-copy-plan.js";

const digest = (hex: string): string => `sha256:${hex.repeat(64)}`;
const attestationOf = (hex: string): string =>
  `ghcr.io/corekraft/auth-attestation@${digest(hex)}`;

function component(hex: string, rejected: string[] = []): ReleaseComponent {
  return { digest: digest(hex), attestation: attestationOf(hex), rejected };
}

function release(
  service: string,
  components: Partial<Record<"frontend" | "bff", ReleaseComponent>>,
): ServiceRelease {
  return { service, components };
}

const frontendHistory = (components: ReleaseComponent[]): ServiceRelease[] =>
  components.map((entry) => release("auth", { frontend: entry }));

test("each component's digest is copied under its derived GHCR path, with its attestation reference", () => {
  const current = [release("auth", { frontend: component("a") })];

  expect(artifactsFor(current, () => [])).toEqual([
    {
      repository: "corekraft/auth/frontend",
      digest: digest("a"),
      origin: "auth frontend",
    },
    {
      repository: "corekraft/auth-attestation",
      digest: digest("a"),
      origin: "auth frontend attestation",
    },
  ]);
});

test("the revert targets are the three distinct digests before the current one, newest first, and the current digest is never repeated", () => {
  const history = [
    component("a"),
    component("b"),
    component("b"),
    component("c"),
    component("d"),
    component("e"),
  ];
  const current = [release("auth", { frontend: component("a") })];

  const labels = artifactsFor(current, () => frontendHistory(history)).map(
    (artifact) => `${artifact.origin}=${artifact.digest.slice(7, 9)}`,
  );

  expect(revertTargetCount).toBe(3);
  expect(labels).toEqual([
    "auth frontend=aa",
    "auth frontend attestation=aa",
    "auth frontend revert target=bb",
    "auth frontend revert target attestation=bb",
    "auth frontend revert target=cc",
    "auth frontend revert target attestation=cc",
    "auth frontend revert target=dd",
    "auth frontend revert target attestation=dd",
  ]);
});

test("a rejected digest is never a revert target, even when it is among the last three", () => {
  const history = [component("b"), component("c"), component("d")];
  const current = [
    release("auth", { frontend: component("a", [digest("c")]) }),
  ];

  const targets = artifactsFor(current, () => frontendHistory(history))
    .filter((artifact) => artifact.origin === "auth frontend revert target")
    .map((artifact) => artifact.digest);

  expect(targets).toEqual([digest("b"), digest("d")]);
});

test("a digest that is not sha256 with 64 lowercase hex characters is refused, naming its file, so no tag can be named", () => {
  const manifest = {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "ServiceRelease",
    metadata: { name: "auth" },
    spec: {
      commit: "c".repeat(40),
      components: {
        frontend: {
          digest: "sha256:abc",
          attestation: attestationOf("a"),
        },
      },
    },
  };

  expect(() =>
    parseRelease(manifest, "infra/environments/vps/services/auth.release.json"),
  ).toThrow(
    "infra/environments/vps/services/auth.release.json: spec.components.frontend.digest must match ^sha256:[0-9a-f]{64}$",
  );
});

test("an attestation reference outside GHCR is refused, naming the component, since the copy reads GHCR only", () => {
  expect(() =>
    attestationArtifact(
      `registry.example.com/corekraft/auth-attestation@${digest("a")}`,
      "auth frontend attestation",
    ),
  ).toThrow(
    "auth frontend attestation: the attestation reference must be on ghcr.io, the copy reads GHCR only",
  );
});

test("an attestation reference outside the organization is refused, since the copy never reads another owner's packages", () => {
  expect(() =>
    attestationArtifact(
      `ghcr.io/someone-else/auth-attestation@${digest("a")}`,
      "auth frontend attestation",
    ),
  ).toThrow(
    "auth frontend attestation: the attestation reference must be under ghcr.io/corekraft/",
  );
});

test("a derived tag names only the signature and the attestation of a digest, each from its own hex", () => {
  expect(derivedTags(digest("a"))).toEqual({
    signature: `sha256-${"a".repeat(64)}.sig`,
    attestation: `sha256-${"a".repeat(64)}.att`,
  });
});

test("a record with no components is refused, naming its file, so an empty release copies nothing silently", () => {
  expect(() =>
    parseRelease(
      {
        apiVersion: "platform.kore.dev/v1alpha1",
        kind: "ServiceRelease",
        metadata: { name: "auth" },
        spec: { commit: "c".repeat(40), components: {} },
      },
      "infra/environments/vps/services/auth.release.json",
    ),
  ).toThrow(
    "infra/environments/vps/services/auth.release.json: spec.components must name frontend, bff or both",
  );
});
