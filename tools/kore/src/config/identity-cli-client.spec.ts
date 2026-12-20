import { expect, test } from "vitest";
import { koreCliClientRequests } from "./identity-cli-client.js";
import { namedClients } from "./identity-named-clients.js";

const environment = "nonprod";

test("the request for the Kore CLI names the client kore-cli", () => {
  const { requests } = koreCliClientRequests({ environment });
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ name: "kore-cli" });
});

test("the request for the Kore CLI uses the device-code credential, which stores no secret", () => {
  const { requests } = koreCliClientRequests({ environment });
  expect(requests[0]).toMatchObject({ credential: "device-code" });
});

test("the request for the Kore CLI lists no roles, because the CLI asks for scopes at login", () => {
  const { requests } = koreCliClientRequests({ environment });
  expect(requests[0]).toMatchObject({ roles: [] });
});

test("an environment that is not a DNS label gives no request and an error that names the value and the fix", () => {
  const { requests, errors } = koreCliClientRequests({
    environment: "Non_prod",
  });
  expect(requests).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('"Non_prod"');
  expect(errors[0]).toContain("Use up to 63 lowercase letters");
});

test("the request for the Kore CLI goes through namedClients with no allowed roles and gives one client and no error", () => {
  const { requests, errors } = koreCliClientRequests({ environment });
  expect(errors).toEqual([]);
  const result = namedClients({ requests, allowedRoles: [] });
  expect(result.errors).toEqual([]);
  expect(result.clients).toEqual([
    { name: "kore-cli", credential: "device-code", roles: [] },
  ]);
});
