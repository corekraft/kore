import { expect, test, vi } from "vitest";
import { answerRequest } from "./secrets-server.js";
import {
  clientToken,
  document,
  fakeOpenBao,
  optionsWith,
  outsiderToken,
  path,
  serviceToken,
  value,
  writeRequest,
  writerToken,
} from "./secrets-server-support.js";

test("answers the OpenAPI document on GET, with no token and no login to OpenBao", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    { method: "GET", url: "/openapi.json", body: "" },
    optionsWith(transport),
  );
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.body)).toEqual(document);
  expect(transport).not.toHaveBeenCalled();
});

test("answers 404 for a path that is not a route of the secrets API", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    { method: "GET", url: "/elsewhere", body: "" },
    optionsWith(transport),
  );
  expect(answer.status).toBe(404);
  expect(JSON.parse(answer.body).error).toContain("No route");
  expect(transport).not.toHaveBeenCalled();
});

test("refuses a call with no token before any login to OpenBao", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(writeRequest(), optionsWith(transport));
  expect(answer.status).toBe(401);
  expect(transport).not.toHaveBeenCalled();
});

test("refuses a token of another suborg before any login to OpenBao", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    writeRequest(outsiderToken),
    optionsWith(transport),
  );
  expect(answer.status).toBe(403);
  expect(transport).not.toHaveBeenCalled();
});

test("logs in once as the role of the request's suborg, and writes with the client token it got", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    writeRequest(writerToken),
    optionsWith(transport),
  );
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.body)).toEqual({
    suborg: "acme",
    service: "billing",
    name: "api-key",
    version: 1,
  });
  const logins = transport.mock.calls.filter(
    ([input]) => new URL(input).pathname === "/v1/auth/kubernetes/login",
  );
  expect(logins).toHaveLength(1);
  expect(JSON.parse(logins[0]![1].body as string)).toEqual({
    role: "secrets-api-acme",
    jwt: serviceToken,
  });
  const writes = transport.mock.calls.filter(([input]) =>
    new URL(input).pathname.startsWith("/v1/kore-suborgs/data/"),
  );
  expect(writes).toHaveLength(1);
  expect(new Headers(writes[0]![1].headers).get("X-Vault-Token")).toBe(
    clientToken,
  );
});

test("refuses a body over the size limit before any login to OpenBao", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    writeRequest(writerToken, JSON.stringify({ value: "x".repeat(2048) })),
    optionsWith(transport),
  );
  expect(answer.status).toBe(413);
  expect(answer.body).not.toContain("xxxxx");
  expect(transport).not.toHaveBeenCalled();
});

test("holds no value in the response or in a log line, on the write that succeeds", async () => {
  const transport = fakeOpenBao();
  const log = vi.fn();
  const answer = await answerRequest(
    writeRequest(writerToken),
    optionsWith(transport, { log }),
  );
  expect(answer.body).not.toContain(value);
  for (const [line] of log.mock.calls) {
    expect(String(line)).not.toContain(value);
  }
});

test("answers 404 and calls nothing while the secrets-api flag is off", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    writeRequest(writerToken),
    optionsWith(transport, { flagOn: () => false }),
  );
  expect(answer.status).toBe(404);
  expect(transport).not.toHaveBeenCalled();
});

test("answers 404 for the OpenAPI document while the secrets-api flag is off, and serves no document", async () => {
  const answer = await answerRequest(
    { method: "GET", url: "/openapi.json", body: "" },
    optionsWith(fakeOpenBao(), { flagOn: () => false }),
  );
  expect(answer.status).toBe(404);
  expect(answer.body).not.toContain(document.openapi);
});

test("refuses a delete that names the current version with 409, for the missing restorable backup, and not with 428, 412 or 401", async () => {
  const transport = fakeOpenBao();
  const answer = await answerRequest(
    {
      method: "DELETE",
      url: path,
      authorization: `Bearer ${writerToken}`,
      body: "",
      ifMatch: "3",
    },
    optionsWith(transport),
  );
  expect(answer.status).toBe(409);
  expect(
    transport.mock.calls.filter(([, init]) => init.method === "DELETE"),
  ).toEqual([]);
});
