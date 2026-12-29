import { expect, test } from "vitest";
import { matchRoute } from "./secrets-api-route.js";

const secretPath = "/v1/suborgs/acme/secrets/billing/api-key";

test("matches a PUT of a secret path to a write route with its suborg, service and name", () => {
  expect(matchRoute({ method: "PUT", path: secretPath })).toEqual({
    kind: "write",
    suborg: "acme",
    service: "billing",
    name: "api-key",
  });
});

test("matches a DELETE of a secret path to a delete route with its suborg, service and name", () => {
  expect(matchRoute({ method: "DELETE", path: secretPath })).toEqual({
    kind: "delete",
    suborg: "acme",
    service: "billing",
    name: "api-key",
  });
});

test("matches a GET of a suborg's secrets to a list route", () => {
  expect(
    matchRoute({ method: "GET", path: "/v1/suborgs/acme/secrets" }),
  ).toEqual({ kind: "list", suborg: "acme" });
});

test("matches no route for a GET of a secret path, because the API lists but does not read a value", () => {
  expect(matchRoute({ method: "GET", path: secretPath })).toBeUndefined();
});

test("matches no route for a PUT to the list path, which names no secret", () => {
  expect(
    matchRoute({ method: "PUT", path: "/v1/suborgs/acme/secrets" }),
  ).toBeUndefined();
});

test("matches no route for a secret path with an extra segment", () => {
  expect(
    matchRoute({ method: "PUT", path: `${secretPath}/extra` }),
  ).toBeUndefined();
});

test("matches no route for a method the API does not offer on a secret path", () => {
  expect(matchRoute({ method: "POST", path: secretPath })).toBeUndefined();
});
