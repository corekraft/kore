import { expect, test } from "vitest";
import {
  agentClientId,
  agentClientRequests,
} from "./identity-agent-clients.js";
import { namedClients } from "./identity-named-clients.js";

const trustDomain = "kore.test";
const environment = "nonprod";

test("the id of a role has the form of the SPIFFE id of the agents namespace", () => {
  expect(agentClientId({ trustDomain, environment, role: "billing" })).toBe(
    "spiffe://kore.test/ns/agents--nonprod/sa/billing",
  );
});

test("an empty role, a role that is not a DNS label, or an environment that is not one gives an error that names it", () => {
  expect(() => agentClientId({ trustDomain, environment, role: "" })).toThrow(
    '""',
  );
  expect(() =>
    agentClientId({ trustDomain, environment, role: "Billing" }),
  ).toThrow('"Billing"');

  const { requests, errors } = agentClientRequests({
    trustDomain,
    environment: "Non_prod",
    roles: ["billing"],
  });
  expect(requests).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"Non_prod"');
});

test("each request names its object with a DNS label of the environment and the role, and keeps the SPIFFE id as clientId", () => {
  const { requests, errors } = agentClientRequests({
    trustDomain,
    environment,
    roles: ["billing"],
  });
  expect(errors).toEqual([]);
  expect(requests).toEqual([
    {
      name: "agent-nonprod-billing",
      clientId: "spiffe://kore.test/ns/agents--nonprod/sa/billing",
      credential: "client-secret",
      roles: [],
    },
  ]);
});

test("the function sorts the requests and holds no repeat", () => {
  const { requests, errors } = agentClientRequests({
    trustDomain,
    environment,
    roles: ["write", "read", "write"],
  });
  expect(errors).toEqual([]);
  expect(requests.map((request) => request.name)).toEqual([
    "agent-nonprod-read",
    "agent-nonprod-write",
  ]);
});

test("a role that makes the object name longer than 63 characters gives an error that names the role", () => {
  const role = "a".repeat(60);
  const { requests, errors } = agentClientRequests({
    trustDomain,
    environment,
    roles: [role],
  });
  expect(requests).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(`"${role}"`);
  expect(errors[0]).toContain("63");
});

test("every request has the credential client-secret and never federated-jwt", () => {
  const { requests } = agentClientRequests({
    trustDomain,
    environment,
    roles: ["billing", "reports"],
  });
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    expect(request.credential).toBe("client-secret");
    expect(request.roles).toEqual([]);
  }
});

test("a request that names the audience and the suborg carries both, and a request that names neither carries neither", () => {
  const withAudience = agentClientRequests({
    trustDomain,
    environment,
    roles: ["billing"],
    audience: "agent-runtime",
    suborg: "factory",
  });
  expect(withAudience.errors).toEqual([]);
  expect(withAudience.requests).toEqual([
    {
      name: "agent-nonprod-billing",
      clientId: "spiffe://kore.test/ns/agents--nonprod/sa/billing",
      credential: "client-secret",
      roles: [],
      audience: "agent-runtime",
      suborg: "factory",
    },
  ]);

  const plain = agentClientRequests({
    trustDomain,
    environment,
    roles: ["billing"],
  });
  expect(plain.requests[0]).not.toHaveProperty("audience");
  expect(plain.requests[0]).not.toHaveProperty("suborg");
});

test("a suborg that is not a DNS label gives an error that names the suborg and no request", () => {
  const { requests, errors } = agentClientRequests({
    trustDomain,
    environment,
    roles: ["billing"],
    audience: "agent-runtime",
    suborg: "Factory_Org",
  });
  expect(requests).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"Factory_Org"');
  expect(errors[0]).toContain("suborg");
});

test("the requests go through namedClients and give one client for each role and no errors", () => {
  const { requests, errors } = agentClientRequests({
    trustDomain,
    environment,
    roles: ["reports", "billing"],
  });
  const result = namedClients({ requests, allowedRoles: [] });
  expect(result.errors).toEqual([]);
  expect(errors).toEqual([]);
  expect(result.clients.map((client) => client.name)).toEqual([
    "agent-nonprod-billing",
    "agent-nonprod-reports",
  ]);
});
