import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

test("the agent-runtime service entry names the approved digest of publish 8ea2e3668f50 and the digest before as next, and the sandbox entry names the next digest of publish 8ea2e3668f50 and keeps its approved digest", async () => {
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
          "ghcr.io/corekraft/agent-runtime/service:0.1.0_8ea2e3668f50@sha256:12cbdee005305722800dc6613234ff75f11f0460536e3453d0fec6e2b336bad9",
        nextImage:
          "ghcr.io/corekraft/agent-runtime/service:0.1.0_f45ba4277f87@sha256:ca1a40d853635f3e8cf24561c0e66b199971f9ecb977fd84bb6e1ef21d37e9b4",
        nextMethod: "cosign-keyless",
        nextSigned: true,
      },
      {
        name: "agent-runtime-agent-sandbox",
        image:
          "ghcr.io/corekraft/agent-runtime/agent-sandbox:0.1.0_da171cff116f@sha256:53469a1f406000a9547d56328e35fffddd00db4af524923b16de831a7b061252",
        nextImage:
          "ghcr.io/corekraft/agent-runtime/agent-sandbox:0.1.0_8ea2e3668f50@sha256:fa03770ac1c9f75f9d79ec0d9d17ddde86c6225ffcc1941a5ba533f1e337dc8a",
        nextMethod: "cosign-keyless",
        nextSigned: true,
      },
    ],
  );
});
