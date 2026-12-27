import { expect, test } from "vitest";
import { checkOpenApiScopes } from "./identity-openapi-scopes.js";

function documentOf(paths: Record<string, unknown>): Record<string, unknown> {
  return { openapi: "3.1.0", paths };
}

test("a document whose operations all state a valid scope gives no fault", () => {
  const document = documentOf({
    "/orders": {
      post: { operationId: "createOrder", "x-kore-scope": "orders:write" },
      get: { operationId: "listOrders", "x-kore-scope": "orders:read" },
    },
  });
  expect(checkOpenApiScopes(document)).toEqual({ faults: [] });
});

test("an operation with no x-kore-scope gives one fault that names its method and path", () => {
  const { faults } = checkOpenApiScopes(
    documentOf({ "/orders": { post: { operationId: "createOrder" } } }),
  );
  expect(faults).toHaveLength(1);
  expect(faults[0]).toContain("POST /orders");
  expect(faults[0]).toContain("x-kore-scope");
});

test("an operation whose scope fails the scope pattern gives one fault", () => {
  const { faults } = checkOpenApiScopes(
    documentOf({
      "/orders": {
        post: { operationId: "createOrder", "x-kore-scope": "Orders:Write" },
      },
    }),
  );
  expect(faults).toHaveLength(1);
  expect(faults[0]).toContain("POST /orders");
});

test("a path item key that is not a method, such as parameters, gives no fault", () => {
  const { faults } = checkOpenApiScopes(
    documentOf({
      "/orders/{id}": {
        parameters: [{ name: "id", in: "path", required: true }],
        get: { operationId: "getOrder", "x-kore-scope": "orders:read" },
      },
    }),
  );
  expect(faults).toEqual([]);
});

test("a document with no paths gives no fault", () => {
  expect(checkOpenApiScopes({ openapi: "3.1.0" })).toEqual({ faults: [] });
});

test("the check gives one fault for each bad operation, in the order of the document", () => {
  const { faults } = checkOpenApiScopes(
    documentOf({
      "/orders": {
        post: { operationId: "createOrder" },
        get: { operationId: "listOrders", "x-kore-scope": "orders:read" },
      },
      "/invoices": {
        delete: {
          operationId: "deleteInvoice",
          "x-kore-scope": "Invoices:Delete",
        },
      },
      "/returns": {
        patch: {},
      },
    }),
  );
  expect(faults).toHaveLength(3);
  expect(faults[0]).toContain("POST /orders");
  expect(faults[1]).toContain("DELETE /invoices");
  expect(faults[2]).toContain("PATCH /returns");
  expect(faults[2]).toContain("operationId");
  expect(faults[2]).toContain("x-kore-scope");
});
