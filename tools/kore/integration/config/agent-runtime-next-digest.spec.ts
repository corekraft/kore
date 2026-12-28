import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

test("the agent-runtime service and sandbox entries name the next digests of publish a3b17d2519a3, and keep their approved digests", async () => {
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
          "ghcr.io/corekraft/agent-runtime/service:0.1.0_f45ba4277f87@sha256:ca1a40d853635f3e8cf24561c0e66b199971f9ecb977fd84bb6e1ef21d37e9b4",
        nextImage:
          "ghcr.io/corekraft/agent-runtime/service:0.1.0_a3b17d2519a3@sha256:0e539ed037fe6a4cedaa5d70506a0d3e1a2b8092336a4d9fbfaa115dd45d8816",
        nextMethod: "cosign-keyless",
        nextSigned: true,
      },
      {
        name: "agent-runtime-agent-sandbox",
        image:
          "ghcr.io/corekraft/agent-runtime/agent-sandbox:0.1.0_da171cff116f@sha256:53469a1f406000a9547d56328e35fffddd00db4af524923b16de831a7b061252",
        nextImage:
          "ghcr.io/corekraft/agent-runtime/agent-sandbox:0.1.0_a3b17d2519a3@sha256:95bf0d3bf6e7620b99b0b77668109c65b18cea4d4b76825215582c2e6301cee8",
        nextMethod: "cosign-keyless",
        nextSigned: true,
      },
    ],
  );
});
