import { describe, expect, test } from "vitest";
import { serviceImage, serviceNamespace } from "./substrate-service.js";

const approvedEntry =
  "ghcr.io/corekraft/agent-runtime/service:0.1.0_f45ba4277f87@sha256:ca1a40d853635f3e8cf24561c0e66b199971f9ecb977fd84bb6e1ef21d37e9b4";

const catalog = {
  components: [
    { name: "kore-agent-substrate", namespace: "ate-system" },
    { name: "kore-agent-runtime", namespace: "agent-runtime--nonprod" },
  ],
};

describe("serviceNamespace", () => {
  test("reads the namespace of the kore-agent-runtime component from the catalog", () => {
    expect(serviceNamespace(catalog)).toBe("agent-runtime--nonprod");
  });

  test("refuses a catalog with no kore-agent-runtime component, and names the catalog file", () => {
    expect(() =>
      serviceNamespace({
        components: [{ name: "kore-agent-substrate", namespace: "ate-system" }],
      }),
    ).toThrow(/kore-agent-runtime.*infra\/catalog\/components\.yaml/s);
  });

  test("refuses a kore-agent-runtime component with no namespace, and names the catalog file", () => {
    expect(() =>
      serviceNamespace({ components: [{ name: "kore-agent-runtime" }] }),
    ).toThrow(/infra\/catalog\/components\.yaml.*namespace/s);
  });
});

describe("serviceImage", () => {
  test("returns the repository and the digest of the approved image, without its tag, as the chart compares it", () => {
    expect(
      serviceImage({
        images: [{ name: "agent-runtime-service", image: approvedEntry }],
      }),
    ).toBe(
      "ghcr.io/corekraft/agent-runtime/service@sha256:ca1a40d853635f3e8cf24561c0e66b199971f9ecb977fd84bb6e1ef21d37e9b4",
    );
  });

  test("refuses an approved images file with no agent-runtime-service entry, and names the file", () => {
    expect(() => serviceImage({ images: [] })).toThrow(
      /infra\/catalog\/approved-images\.yaml.*agent-runtime-service/s,
    );
  });

  test("refuses an agent-runtime-service image with no sha256 digest", () => {
    expect(() =>
      serviceImage({
        images: [
          {
            name: "agent-runtime-service",
            image: "ghcr.io/corekraft/agent-runtime/service:0.1.0",
          },
        ],
      }),
    ).toThrow(/has no sha256 digest/);
  });
});
