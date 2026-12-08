import { expect, test } from "vitest";
import { serviceNamespace } from "./service-namespace.js";

test("a service's namespace in an environment is <service>--<environment>, the namespace the XRD gives its claims", () => {
  expect(serviceNamespace("orders", "vps")).toBe("orders--vps");
  expect(serviceNamespace("leads", "local")).toBe("leads--local");
});
