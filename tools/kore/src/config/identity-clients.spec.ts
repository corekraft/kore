import { expect, test } from "vitest";
import { callerClients } from "./identity-clients.js";
import type { ScopeManifest } from "./identity-scopes.js";

const trustDomain = "kore.example";

function service(
  name: string,
  grants: { caller: string; scopes: string[] }[] = [],
) {
  const manifest: ScopeManifest = {
    spec: { components: { [name]: { scopes: [], grants } } },
  };
  return { name, manifest };
}

test("a caller with a record gets one client with the id of its SPIFFE identity", () => {
  const { clients, errors } = callerClients({
    services: [
      service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
      service("billing"),
    ],
    environment: "prod",
    trustDomain,
  });
  expect(errors).toEqual([]);
  expect(clients.map((client) => client.clientId)).toEqual([
    "spiffe://kore.example/ns/billing--prod/sa/billing",
  ]);
});

test("the namespace has the form name--environment", () => {
  const { clients } = callerClients({
    services: [
      service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
      service("billing"),
    ],
    environment: "staging",
    trustDomain,
  });
  expect(clients[0]?.clientId).toBe(
    "spiffe://kore.example/ns/billing--staging/sa/billing",
  );
});

test("the scopes of two grants join with no repeat", () => {
  const { clients } = callerClients({
    services: [
      service("orders", [
        { caller: "billing", scopes: ["orders:read", "orders:write"] },
        { caller: "billing", scopes: ["orders:read", "orders:list"] },
      ]),
      service("billing"),
    ],
    environment: "prod",
    trustDomain,
  });
  expect(clients[0]?.scopes).toEqual([
    "orders:list",
    "orders:read",
    "orders:write",
  ]);
});

test("the code sorts the clients", () => {
  const { clients } = callerClients({
    services: [
      service("reports"),
      service("billing"),
      service("orders", [
        { caller: "reports", scopes: ["orders:read"] },
        { caller: "billing", scopes: ["orders:read"] },
      ]),
    ],
    environment: "prod",
    trustDomain,
  });
  expect(clients.map((client) => client.clientId)).toEqual([
    "spiffe://kore.example/ns/billing--prod/sa/billing",
    "spiffe://kore.example/ns/reports--prod/sa/reports",
  ]);
});

test("a caller with no record gets no client and one error", () => {
  const { clients, errors } = callerClients({
    services: [
      service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
    ],
    environment: "prod",
    trustDomain,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("has no record");
  expect(errors[0]).toContain("billing");
});

test("a grant from an agent role gives a client with the agent id and the scopes", () => {
  const { clients, errors } = callerClients({
    services: [
      service("orders", [
        { caller: "billing", scopes: ["orders:read", "orders:list"] },
      ]),
    ],
    agentRoles: ["billing"],
    environment: "prod",
    trustDomain,
  });
  expect(errors).toEqual([]);
  expect(clients).toEqual([
    {
      clientId: "spiffe://kore.example/ns/agents--prod/sa/billing",
      scopes: ["orders:list", "orders:read"],
    },
  ]);
});

test("a name that is both an agent role and a service gives an error", () => {
  const { clients, errors } = callerClients({
    services: [
      service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
      service("billing"),
    ],
    agentRoles: ["billing"],
    environment: "prod",
    trustDomain,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("both an agent role and a service");
  expect(errors[0]).toContain("billing");
});

test("an unknown caller still gets the no-record error when agent roles are given", () => {
  const { clients, errors } = callerClients({
    services: [
      service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
    ],
    agentRoles: ["reports"],
    environment: "prod",
    trustDomain,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("has no record");
  expect(errors[0]).toContain("billing");
});

test("without agentRoles the result is the same as before", () => {
  expect(
    callerClients({
      services: [
        service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
        service("billing"),
      ],
      environment: "prod",
      trustDomain,
    }),
  ).toEqual({
    clients: [
      {
        clientId: "spiffe://kore.example/ns/billing--prod/sa/billing",
        scopes: ["orders:read"],
      },
    ],
    errors: [],
  });
});

test("a service that no grant names gets no client", () => {
  const { clients } = callerClients({
    services: [
      service("orders", [{ caller: "billing", scopes: ["orders:read"] }]),
      service("billing"),
      service("reports"),
    ],
    environment: "prod",
    trustDomain,
  });
  expect(clients.map((client) => client.clientId)).toEqual([
    "spiffe://kore.example/ns/billing--prod/sa/billing",
  ]);
});

test("a record with no grants gives no clients and no errors", () => {
  expect(
    callerClients({
      services: [service("orders")],
      environment: "prod",
      trustDomain,
    }),
  ).toEqual({ clients: [], errors: [] });
});
