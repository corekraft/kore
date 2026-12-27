import { expect, test } from "vitest";
import { namedClients } from "../../../src/config/index.js";

const allowedRoles = ["read", "write", "admin"];
const vendorNames = ["keycloak", "crossplane", "istio", "spire", "envoy"];

test("a request with allowed roles gives one client with sorted roles and no repeat", () => {
  const { clients, errors } = namedClients({
    requests: [
      {
        name: "orders-api",
        credential: "federated-jwt",
        roles: ["write", "read", "write"],
      },
    ],
    allowedRoles,
  });
  expect(errors).toEqual([]);
  expect(clients).toEqual([
    {
      name: "orders-api",
      credential: "federated-jwt",
      roles: ["read", "write"],
    },
  ]);
});

test("the same request again gives an equal client and equal bytes", () => {
  const request = {
    name: "orders-api",
    credential: "client-secret",
    roles: ["read"],
  };
  const first = namedClients({ requests: [request], allowedRoles });
  const second = namedClients({ requests: [request], allowedRoles });
  expect(second.clients).toEqual(first.clients);
  expect(JSON.stringify(second.clients)).toBe(JSON.stringify(first.clients));
});

test("a role that is not allowed gives an error that names the role, lists the allowed roles and states the next step", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "orders-api", credential: "device-code", roles: ["delete"] },
    ],
    allowedRoles,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"delete"');
  expect(errors[0]).toContain("admin, read, write");
  expect(errors[0]).toContain(
    "Use one of the allowed roles, or ask the owner of the product to add the role.",
  );
});

test("two requests with the same name and other roles give an error", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "orders-api", credential: "federated-jwt", roles: ["read"] },
      { name: "orders-api", credential: "federated-jwt", roles: ["write"] },
    ],
    allowedRoles,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"orders-api"');
});

test("a credential that is not one of the three modes gives an error", () => {
  const { clients, errors } = namedClients({
    requests: [{ name: "orders-api", credential: "password", roles: ["read"] }],
    allowedRoles,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("federated-jwt, client-secret, device-code");
});

test("the client and the errors hold no vendor name", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "orders-api", credential: "federated-jwt", roles: ["read"] },
      { name: "billing-api", credential: "password", roles: ["delete"] },
    ],
    allowedRoles,
  });
  expect(clients).toHaveLength(1);
  expect(errors).toHaveLength(2);
  const text = JSON.stringify({ clients, errors }).toLowerCase();
  for (const vendor of vendorNames) {
    expect(text).not.toContain(vendor);
  }
});
