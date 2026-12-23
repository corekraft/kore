import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { expect, test, vi } from "vitest";
import type { Transport } from "./secrets-openbao-store.js";
import {
  answerRequest,
  secretsListener,
  type ServerOptions,
} from "./secrets-server.js";
import type { Caller, TokenVerifier } from "./secrets-api.js";

function listenerRequest(
  method: string,
  url: string,
  chunks: Buffer[],
  token?: string,
) {
  return Object.assign(Readable.from(chunks), {
    method,
    url,
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  }) as unknown as IncomingMessage;
}

function listenerResponse() {
  return { statusCode: 0, setHeader: vi.fn(), end: vi.fn() };
}

const word = (...parts: string[]) => parts.join("-");
const value = word("sample", "payload", "7e2a");
const serviceToken = word("made", "up", "service", "account");
const clientToken = word("made", "up", "client", "token");
const writerToken = word("token", "acme", "writer");
const outsiderToken = word("token", "globex", "writer");
const callers: Record<string, Caller> = {
  [writerToken]: { suborg: "acme", roles: ["write"] },
  [outsiderToken]: { suborg: "globex", roles: ["write"] },
};
const path = "/v1/suborgs/acme/secrets/billing/api-key";
const document = { openapi: "3.1.0", info: { title: "Secrets API" } };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fakeOpenBao() {
  const transport = vi.fn<Transport>(async (input, init) => {
    const url = new URL(input);
    if (url.pathname === "/v1/auth/kubernetes/login") {
      return json(200, { auth: { client_token: clientToken } });
    }
    const token = new Headers(init.headers).get("X-Vault-Token");
    if (token !== clientToken) {
      return json(403, { errors: ["permission denied"] });
    }
    return json(200, { data: { version: 1 } });
  });
  return transport;
}

function optionsWith(
  transport: Transport,
  overrides: Partial<ServerOptions> = {},
): ServerOptions {
  const verifier: TokenVerifier = {
    verify: async (token) => callers[token],
  };
  return {
    verifier,
    openBaoAddress: "https://openbao.test:8200",
    readServiceAccountToken: async () => serviceToken,
    transport,
    openApiDocument: document,
    flagOn: () => true,
    firstValue: {
      read: async () => ({
        restoreDrillPassed: true,
        snapshotJobRan: true,
        offBoxCopiesConfirmed: true,
      }),
    },
    log: vi.fn(),
    maxBodyBytes: 1024,
    ...overrides,
  };
}

function writeRequest(token?: string, body = JSON.stringify({ value })) {
  return {
    method: "PUT",
    url: path,
    authorization: token === undefined ? undefined : `Bearer ${token}`,
    body,
  };
}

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
  expect(JSON.parse(String(logins[0]![1].body))).toEqual({
    role: "secrets-api-acme",
    jwt: serviceToken,
  });
  const writes = transport.mock.calls.filter(([input]) =>
    new URL(input).pathname.startsWith("/v1/secret/data/"),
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

test("the listener reads the body, answers the write, and holds no value in its answer", async () => {
  const transport = fakeOpenBao();
  const res = listenerResponse();
  await secretsListener(optionsWith(transport))(
    listenerRequest(
      "PUT",
      path,
      [Buffer.from(JSON.stringify({ value }))],
      writerToken,
    ),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).toBe(200);
  expect(res.setHeader).toHaveBeenCalledWith(
    "Content-Type",
    "application/json",
  );
  expect(String(res.end.mock.calls[0]![0])).not.toContain(value);
});

test("the listener answers 413 for a body over the size limit, before any login to OpenBao", async () => {
  const transport = fakeOpenBao();
  const res = listenerResponse();
  await secretsListener(optionsWith(transport))(
    listenerRequest("PUT", path, [Buffer.alloc(4096, "x")], writerToken),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).toBe(413);
  expect(transport).not.toHaveBeenCalled();
});

test("answers 500 when something fails inside the server, and logs only the kind of the failure", async () => {
  const transport = fakeOpenBao();
  const log = vi.fn();
  const broken = optionsWith(transport, {
    log,
    verifier: {
      verify: async () => {
        throw new Error(`the verifier broke on ${value}`);
      },
    },
  });
  const res = listenerResponse();
  await secretsListener(broken)(
    listenerRequest(
      "PUT",
      path,
      [Buffer.from(JSON.stringify({ value }))],
      writerToken,
    ),
    res as unknown as ServerResponse,
  );
  expect(res.statusCode).toBe(500);
  expect(String(res.end.mock.calls[0]![0])).not.toContain(value);
  expect(log).toHaveBeenCalledWith(expect.stringContaining("Error"));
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
