import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

test("the agent-runtime service and sandbox entries name the next digests of publishes f45ba4277f87 and da171cff116f, and keep their approved digests", async () => {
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
  const entries = approved.images.filter((entry) =>
    ["agent-runtime-service", "agent-runtime-agent-sandbox"].includes(
      entry.name,
    ),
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
        name: "agent-runtime-service",
        image:
          "ghcr.io/corekraft/agent-runtime/service:0.1.0_99c171b463a9@sha256:5f476ebec9beba3eed44d433bb923351ef993e9e9a038a556ecbb0c23c3b4647",
        nextImage:
          "ghcr.io/corekraft/agent-runtime/service:0.1.0_f45ba4277f87@sha256:ca1a40d853635f3e8cf24561c0e66b199971f9ecb977fd84bb6e1ef21d37e9b4",
        nextMethod: "cosign-keyless",
        nextSigned: true,
      },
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
