import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { unmirroredImages } from "../../src/testing/index.js";

const DIGEST =
  "sha256:d0421e0fcee69315815c93203331b0ae54698e486d009a6d41a0933804979bc8";
const SIGNER =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.75.0";

test("the approved list holds exactly one keycloak entry: the v0.75.0 release digest, signed by that tag's release workflow, with no tag", async () => {
  const root = await findRoot();
  const approved: {
    images: {
      image: string;
      name: string;
      component: string;
      evidence: { method: string; source: string; provenance: unknown };
    }[];
  } = JSON.parse(
    await readFile(join(root, "infra/catalog/approved-images.yaml"), "utf8"),
  );
  const entries = approved.images.filter((entry) => entry.name === "keycloak");
  assert.deepEqual(
    entries.map(({ image, component, evidence }) => ({
      image,
      component,
      method: evidence.method,
      provenance: evidence.provenance,
    })),
    [
      {
        image: `ghcr.io/corekraft/kore/keycloak@${DIGEST}`,
        component: "kore-platform-keycloak",
        method: "registry-digest",
        provenance: {
          signed: true,
          issuer: "https://token.actions.githubusercontent.com",
          identity: SIGNER,
        },
      },
    ],
  );
});

test("the keycloak source text names the release that built, pushed and signed the image, says nothing deploys it yet, and says the next release's mirror job copies it", async () => {
  const root = await findRoot();
  const approved: {
    images: { name: string; evidence: { source: string } }[];
  } = JSON.parse(
    await readFile(join(root, "infra/catalog/approved-images.yaml"), "utf8"),
  );
  const source = approved.images.find(
    (entry) => entry.name === "keycloak",
  )!.evidence.source;
  assert.match(source, /v0\.75\.0/);
  assert.match(source, /built, pushed and signed/i);
  assert.match(source, /keycloak-image\.lock\.json/);
  assert.match(source, /Nothing deploys it yet/);
  assert.match(source, /mirror job of the next release tag copies it/);
});

test("the keycloak source text does not claim a crane or cosign check, because this pull request holds no output of either", async () => {
  const root = await findRoot();
  const approved: {
    images: { name: string; evidence: { source: string } }[];
  } = JSON.parse(
    await readFile(join(root, "infra/catalog/approved-images.yaml"), "utf8"),
  );
  const source = approved.images.find(
    (entry) => entry.name === "keycloak",
  )!.evidence.source;
  assert.doesNotMatch(source, /crane/);
  assert.doesNotMatch(source, /cosign verify/);
});

test("the mirror exempts the keycloak image, because nothing deploys the image until the Identity chart takes it behind a flag", () => {
  assert.match(
    unmirroredImages["keycloak"] ?? "",
    /nothing deploys the image until the Identity chart takes it behind a flag/,
  );
});
