import { expect, test, vi } from "vitest";
import {
  kubernetesLoginFor,
  type LoginOptions,
} from "./secrets-openbao-login.js";
import type { Transport } from "./secrets-openbao-store.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";

const word = (...parts: string[]) => parts.join("-");
const address = "https://openbao.test:8200";
const serviceAccountToken = word("made", "up", "service", "account");
const clientToken = word("made", "up", "client", "token");

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function loginWith(
  transport: Transport,
  overrides: Partial<LoginOptions> = {},
) {
  return kubernetesLoginFor({
    address,
    readServiceAccountToken: async () => serviceAccountToken,
    transport,
    ...overrides,
  });
}

async function failureOf(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (!(error instanceof Error)) {
    throw new Error("expected the login to fail, but it succeeded");
  }
  return error.message;
}

test("logs in with the role of the suborg and the server's own ServiceAccount token, and returns the client token", async () => {
  const transport = vi.fn<Transport>(async () =>
    json(200, { auth: { client_token: clientToken } }),
  );
  const token = await loginWith(transport)("acme");
  expect(token).toBe(clientToken);
  const [input, init] = transport.mock.calls[0]!;
  expect(input).toBe(`${address}/v1/auth/kubernetes/login`);
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body as string)).toEqual({
    role: "secrets-api-acme",
    jwt: serviceAccountToken,
  });
});

test("refuses a login that OpenBao refuses, and its error holds neither token", async () => {
  const transport = vi.fn<Transport>(async () =>
    json(403, { errors: [serviceAccountToken] }),
  );
  const message = await failureOf(loginWith(transport)("acme"));
  expect(message).toContain("secrets-api-acme");
  expect(message).toContain("403");
  expect(message).not.toContain(serviceAccountToken);
  expect(message).not.toContain(clientToken);
});

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("expected the login to fail, but it succeeded");
    },
    (caught: unknown) => caught,
  );
}

test("a refused login raises a SecretsServerFailure, so its fix text can reach the log", async () => {
  const transport = vi.fn<Transport>(async () => json(403, {}));
  const error = await errorOf(loginWith(transport)("acme"));
  expect(error).toBeInstanceOf(SecretsServerFailure);
});

test("a login answer that is no JSON raises a failure with the cause unreadable-answer, and names the chart value to check", async () => {
  const answer = "made-up-unreadable-answer-7f3a";
  const transport = vi.fn<Transport>(
    async () => new Response(answer, { status: 200 }),
  );
  const error = await errorOf(loginWith(transport)("acme"));
  expect(error).toBeInstanceOf(SecretsServerFailure);
  const failure = error as SecretsServerFailure;
  expect(failure.failureCause).toBe("unreadable-answer");
  expect(failure.message).toContain("openBao.address");
  expect(failure.message).toContain("acme");
  expect(failure.message).not.toContain(answer);
});

test("refuses an OpenBao answer with no client token, and names the step to take", async () => {
  const transport = vi.fn<Transport>(async () => json(200, { auth: {} }));
  const message = await failureOf(loginWith(transport)("acme"));
  expect(message).toContain("no client token");
  expect(message).toContain("secrets-api-acme");
});

test("refuses a suborg name that is not one segment, and calls nothing", async () => {
  const transport = vi.fn<Transport>();
  const readToken = vi.fn(async () => serviceAccountToken);
  const message = await failureOf(
    loginWith(transport, { readServiceAccountToken: readToken })(
      "acme/billing",
    ),
  );
  expect(message).toContain("must be one name");
  expect(transport).not.toHaveBeenCalled();
  expect(readToken).not.toHaveBeenCalled();
});

test("refuses a suborg name that begins with a reserved word of the role names, and calls nothing", async () => {
  const transport = vi.fn<Transport>();
  const readToken = vi.fn(async () => serviceAccountToken);
  const message = await failureOf(
    loginWith(transport, { readServiceAccountToken: readToken })(
      "workers-acme",
    ),
  );
  expect(message).toContain("must not begin with");
  expect(transport).not.toHaveBeenCalled();
  expect(readToken).not.toHaveBeenCalled();
});

test("refuses a suborg name that starts with kore-, and calls nothing", async () => {
  const transport = vi.fn<Transport>();
  const readToken = vi.fn(async () => serviceAccountToken);
  const message = await failureOf(
    loginWith(transport, { readServiceAccountToken: readToken })(
      "kore-billing",
    ),
  );
  expect(message).toContain("kore-");
  expect(transport).not.toHaveBeenCalled();
  expect(readToken).not.toHaveBeenCalled();
});

test("names the file it could not read when the ServiceAccount token is missing, and calls nothing", async () => {
  const transport = vi.fn<Transport>();
  const message = await failureOf(
    loginWith(transport, {
      readServiceAccountToken: async () => {
        throw new Error("ENOENT");
      },
    })("acme"),
  );
  expect(message).toContain("ServiceAccount token");
  expect(transport).not.toHaveBeenCalled();
});

test("an OpenBao that cannot be reached gives an error that names the address and holds no token", async () => {
  const transport = vi.fn<Transport>(async () => {
    throw new Error(`socket to ${serviceAccountToken}`);
  });
  const message = await failureOf(loginWith(transport)("acme"));
  expect(message).toContain(address);
  expect(message).not.toContain(serviceAccountToken);
});
