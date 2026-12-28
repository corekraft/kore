import { expect, test } from "vitest";
import {
  assertNoValueInLogLine,
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "../../../src/security/index.js";
import { createSecretsStub } from "./secrets-stub-support.js";

const word = (...parts: string[]) => parts.join("-");
const value = word("sample", "payload", "9d1c");
const writerToken = word("token", "acme", "writer");
const readerToken = word("token", "acme", "reader");
const globexWriterToken = word("token", "globex", "writer");
const callers: Record<string, Caller> = {
  [writerToken]: { suborg: "acme", roles: ["write"] },
  [readerToken]: { suborg: "acme", roles: ["read"] },
  [globexWriterToken]: { suborg: "globex", roles: ["write"] },
};
const secretPath = (suborg: string) =>
  `/v1/suborgs/${suborg}/secrets/billing/api-key`;
const listPath = (suborg: string) => `/v1/suborgs/${suborg}/secrets`;
const bearer = (token: string | undefined) =>
  token === undefined ? undefined : `Bearer ${token}`;
const put = (token: string | undefined, suborg = "acme"): SecretsRequest => ({
  method: "PUT",
  path: secretPath(suborg),
  authorization: bearer(token),
  body: JSON.stringify({ value }),
});
const list = (token: string | undefined, suborg = "acme"): SecretsRequest => ({
  method: "GET",
  path: listPath(suborg),
  authorization: bearer(token),
});

test("a write with the write role returns a version, and the next write returns the next version", async () => {
  const stub = createSecretsStub(callers);
  const first = await handleSecretsRequest(put(writerToken), stub.dependencies);
  const second = await handleSecretsRequest(
    put(writerToken),
    stub.dependencies,
  );
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ version: 1 });
  expect(second.status).toBe(200);
  expect(second.body).toMatchObject({ version: 2 });
});

test("a list with the read role returns the names and the versions, and never a value", async () => {
  const stub = createSecretsStub(callers);
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  const response = await handleSecretsRequest(
    list(readerToken),
    stub.dependencies,
  );
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    secrets: [{ name: "billing/api-key", versions: [1] }],
  });
  expect(JSON.stringify(response.body)).not.toContain(value);
});

test("a write with only the read role is refused, and the error names the write role", async () => {
  const stub = createSecretsStub(callers);
  const response = await handleSecretsRequest(
    put(readerToken),
    stub.dependencies,
  );
  expect(response.status).toBe(403);
  expect(response.body.error).toContain("lacks the write role");
  expect(await stub.store.list("acme")).toEqual([]);
});

test("a request with no token is refused, and the error tells the caller to send a bearer token", async () => {
  const stub = createSecretsStub(callers);
  const response = await handleSecretsRequest(
    put(undefined),
    stub.dependencies,
  );
  expect(response.status).toBe(401);
  expect(response.body.error).toContain("Send `Authorization: Bearer <token>`");
  expect(await stub.store.list("acme")).toEqual([]);
});

test("a caller of suborg acme cannot write or list the secrets of suborg globex", async () => {
  const stub = createSecretsStub(callers);
  const write = await handleSecretsRequest(
    put(writerToken, "globex"),
    stub.dependencies,
  );
  expect(write.status).toBe(403);
  expect(write.body.error).toContain("suborg `globex`");
  const read = await handleSecretsRequest(
    list(readerToken, "globex"),
    stub.dependencies,
  );
  expect(read.status).toBe(403);
  expect(await stub.store.list("globex")).toEqual([]);
});

test("no log line holds the value, on a success, on a refusal and on a store failure", async () => {
  const stub = createSecretsStub(callers);
  const failingStore = {
    ...stub.store,
    write: async () => {
      throw new Error("the store is unreachable");
    },
  };
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  await handleSecretsRequest(put(readerToken), stub.dependencies);
  await handleSecretsRequest(put(writerToken), {
    ...stub.dependencies,
    store: failingStore,
  });
  expect(stub.lines).toHaveLength(4);
  expect(stub.lines[2]).toBe(
    `the write of ${secretPath("acme")} stopped with other`,
  );
  for (const line of stub.lines) {
    expect(() => assertNoValueInLogLine(line, value)).not.toThrow();
  }
});

test("an unknown route is refused with an error that names the write route and the list route", async () => {
  const stub = createSecretsStub(callers);
  const response = await handleSecretsRequest(
    { method: "GET", path: "/v1/nothing-here" },
    stub.dependencies,
  );
  expect(response.status).toBe(404);
  expect(response.body.error).toContain(
    "PUT /v1/suborgs/<suborg>/secrets/<service>/<name>",
  );
  expect(response.body.error).toContain("GET /v1/suborgs/<suborg>/secrets");
});

const remove = (token: string, ifMatch?: string): SecretsRequest => ({
  method: "DELETE",
  path: secretPath("acme"),
  authorization: bearer(token),
  ifMatch,
});

test("a delete that names the current version removes every version of the secret", async () => {
  const stub = createSecretsStub(callers);
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  const response = await handleSecretsRequest(
    remove(writerToken, "2"),
    stub.dependencies,
  );
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    suborg: "acme",
    service: "billing",
    name: "api-key",
    deleted: true,
  });
  const listed = await handleSecretsRequest(
    list(readerToken),
    stub.dependencies,
  );
  expect(JSON.stringify(listed.body)).not.toContain("billing/api-key");
});

test("a delete with no If-Match header is refused with 428, and the secret stays", async () => {
  const stub = createSecretsStub(callers);
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  const response = await handleSecretsRequest(
    remove(writerToken),
    stub.dependencies,
  );
  expect(response.status).toBe(428);
  const listed = await handleSecretsRequest(
    list(readerToken),
    stub.dependencies,
  );
  expect(JSON.stringify(listed.body)).toContain("billing/api-key");
});

test("a delete whose If-Match names an older version is refused with 412, and the newer version stays", async () => {
  const stub = createSecretsStub(callers);
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  await handleSecretsRequest(put(writerToken), stub.dependencies);
  const response = await handleSecretsRequest(
    remove(writerToken, "1"),
    stub.dependencies,
  );
  expect(response.status).toBe(412);
  const listed = await handleSecretsRequest(
    list(readerToken),
    stub.dependencies,
  );
  expect(JSON.stringify(listed.body)).toContain("billing/api-key");
});
