import { describe, expect, test } from "vitest";
import { serviceImage, serviceNamespace } from "./substrate-service.js";

const digest = `ghcr.io/corekraft/agent-runtime/service:0.1.0_f45ba4277f87@sha256:${"a".repeat(64)}`;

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
  test("reads the digest-pinned agent-runtime-service image from the approved images", () => {
    expect(
      serviceImage({
        images: [{ name: "agent-runtime-service", image: digest }],
      }),
    ).toBe(digest);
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
