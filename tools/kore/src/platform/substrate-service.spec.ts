import { describe, expect, test } from "vitest";
import { serviceNamespace } from "./substrate-service.js";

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
