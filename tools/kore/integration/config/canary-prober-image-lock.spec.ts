import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const DIGEST =
  "sha256:c8577494c38d5771672bebd52a4054ac6df0e90c5d8082fcc0fbd6832fe9ce41";

test("the approved list holds exactly one canary-prober entry: the v0.52.0 release digest, signed by that tag's release workflow, with no tag", async () => {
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
  const entries = approved.images.filter(
    (entry) => entry.name === "canary-prober",
  );
  assert.deepEqual(
    entries.map(({ image, component, evidence }) => ({
      image,
      component,
      method: evidence.method,
      provenance: evidence.provenance,
    })),
    [
      {
        image: `ghcr.io/corekraft/kore/canary-prober@${DIGEST}`,
        component: "kore-canary-prober",
        method: "registry-digest",
        provenance: {
          signed: true,
          issuer: "https://token.actions.githubusercontent.com",
          identity:
            "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.52.0",
        },
      },
    ],
  );
});

test("the canary-prober source text names the release that built, pushed and signed the image, says nothing deploys it yet, and says the next release's mirror job copies it", async () => {
  const root = await findRoot();
  const approved: {
    images: { name: string; evidence: { source: string } }[];
  } = JSON.parse(
    await readFile(join(root, "infra/catalog/approved-images.yaml"), "utf8"),
  );
  const source = approved.images.find(
    (entry) => entry.name === "canary-prober",
  )!.evidence.source;
  assert.match(source, /v0\.52\.0/);
  assert.match(source, /built, pushed and signed/i);
  assert.match(source, /Nothing deploys it yet/);
  assert.match(source, /mirror job of the next release tag copies it/);
});

test("the images lock does not name the canary-prober image: the release writes its lock row, not the local image lock", async () => {
  const root = await findRoot();
  assert.doesNotMatch(
    await readFile(join(root, "infra/catalog/images.lock.json"), "utf8"),
    /canary-prober/,
  );
});
