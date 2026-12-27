import { expect, test } from "vitest";
import { mcpToolOf } from "./identity-mcp-tools.js";

const method = "post";
const path = "/orders";

function toolOf(operation: Record<string, unknown>) {
  return mcpToolOf({ method, path, operation });
}

function faultsOf(operation: Record<string, unknown>): string[] {
  const result = toolOf(operation);
  if ("name" in result) {
    throw new Error(
      `Expected faults, but the operation gave the tool "${result.name}".`,
    );
  }
  return result.faults;
}

test("an operation with an operationId and a valid x-kore-scope gives its name and its scope", () => {
  expect(
    toolOf({ operationId: "createOrder", "x-kore-scope": "orders:write" }),
  ).toEqual({ name: "createOrder", scope: "orders:write" });
});

test("an operation with no operationId is refused with a fault that names its method and path", () => {
  const faults = faultsOf({ "x-kore-scope": "orders:write" });
  expect(faults).toHaveLength(1);
  expect(faults[0]).toContain("POST /orders");
  expect(faults[0]).toContain("operationId");
});

test("an operation with no x-kore-scope is refused, because there is no default scope", () => {
  const faults = faultsOf({ operationId: "createOrder" });
  expect(faults).toHaveLength(1);
  expect(faults[0]).toContain("POST /orders");
  expect(faults[0]).toContain("no default scope");
});

test("an operation with a scope that fails the scope pattern is refused with a fault that shows the scope", () => {
  const faults = faultsOf({
    operationId: "createOrder",
    "x-kore-scope": "Orders:Write",
  });
  expect(faults).toHaveLength(1);
  expect(faults[0]).toContain("POST /orders");
  expect(faults[0]).toContain('"Orders:Write"');
});

test("the same operation gives the same result on every call", () => {
  const operation = {
    operationId: "createOrder",
    "x-kore-scope": "orders:write",
  };
  expect(toolOf(operation)).toEqual(toolOf(operation));
});

test("a key other than operationId and x-kore-scope changes nothing", () => {
  const plain = { operationId: "createOrder", "x-kore-scope": "orders:write" };
  expect(
    toolOf({ ...plain, summary: "Places an order", responses: {} }),
  ).toEqual(toolOf(plain));
});
