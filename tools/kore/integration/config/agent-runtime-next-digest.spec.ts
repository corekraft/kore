import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

test("the agent-runtime sandbox entry names the next digest of publish da171cff116f, and keeps its approved digest", async () => {
  const root = await findRoot();
  const approved: {
    images: {
      image: string;
      name: string;
      next?: {
        image: string;
        evidence: { method: string; provenance: { signed: boolean } };
      };
    }[];
  } = JSON.parse(
    await readFile(join(root, "infra/catalog/approved-images.yaml"), "utf8"),
  );
  const entries = approved.images.filter(
    (entry) => entry.name === "agent-runtime-agent-sandbox",
  );
  assert.deepEqual(
    entries.map(({ name, image, next }) => ({
      name,
      image,
      nextImage: next?.image,
      nextMethod: next?.evidence.method,
      nextSigned: next?.evidence.provenance.signed,
    })),
    [
      {
        name: "agent-runtime-agent-sandbox",
        image:
          "ghcr.io/corekraft/agent-runtime/agent-sandbox:0.1.0_99c171b463a9@sha256:49c25ddfa9bbc3a6c679a197b87a7b02f42fb3ecd36874226b0e8d30bdd28f3d",
        nextImage:
          "ghcr.io/corekraft/agent-runtime/agent-sandbox:0.1.0_da171cff116f@sha256:53469a1f406000a9547d56328e35fffddd00db4af524923b16de831a7b061252",
        nextMethod: "cosign-keyless",
        nextSigned: true,
      },
    ],
  );
});
