import { expect, test } from "vitest";
import { namedClients } from "./index.js";

const allowedRoles = ["read", "write"];

test("the same name, credential and roles twice gives one client and no error", () => {
  const request = {
    name: "orders-api",
    credential: "client-secret",
    roles: ["read"],
  };
  expect(namedClients({ requests: [request, request], allowedRoles })).toEqual({
    clients: [
      { name: "orders-api", credential: "client-secret", roles: ["read"] },
    ],
    errors: [],
  });
});

test("the clients come out sorted by name, not in request order", () => {
  const { clients } = namedClients({
    requests: [
      { name: "reports", credential: "device-code", roles: ["read"] },
      { name: "billing", credential: "device-code", roles: ["read"] },
    ],
    allowedRoles,
  });
  expect(clients.map((client) => client.name)).toEqual(["billing", "reports"]);
});

test("the same name with another credential gives an error that names the client and no client", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "orders-api", credential: "federated-jwt", roles: ["read"] },
      { name: "orders-api", credential: "client-secret", roles: ["read"] },
    ],
    allowedRoles,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"orders-api"');
});

test("a refused request leaves the other clients in place", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "billing", credential: "device-code", roles: ["delete"] },
      { name: "reports", credential: "device-code", roles: ["read"] },
    ],
    allowedRoles,
  });
  expect(clients.map((client) => client.name)).toEqual(["reports"]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"billing"');
});

test("a name with a refused request gets no client, even with a valid request beside it", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "orders-api", credential: "device-code", roles: ["delete"] },
      { name: "orders-api", credential: "device-code", roles: ["read"] },
    ],
    allowedRoles,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(1);
});

test("a request with a bad credential and a bad role gives one error for each problem and no client", () => {
  const { clients, errors } = namedClients({
    requests: [
      { name: "orders-api", credential: "password", roles: ["delete"] },
    ],
    allowedRoles,
  });
  expect(clients).toEqual([]);
  expect(errors).toHaveLength(2);
});

test("a repeated role that is not allowed gives one error, not one per repeat", () => {
  const { errors } = namedClients({
    requests: [
      {
        name: "orders-api",
        credential: "device-code",
        roles: ["delete", "delete"],
      },
    ],
    allowedRoles,
  });
  expect(errors).toHaveLength(1);
});
