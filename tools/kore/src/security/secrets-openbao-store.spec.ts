import { expect, test, vi } from "vitest";
import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";

const value = "value-under-test-b41c";
const address = "https://openbao.test:8200";
const acmeToken = "token-issued-for-acme";
const dataRoute = "/v1/secret/data/";
const metadataRoute = "/v1/secret/metadata/";

interface Recorded {
  method: string;
  url: string;
  token: string | null;
  body: string;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function keyOf(path: string, route: string): string {
  return decodeURIComponent(path.slice(route.length));
}

function listKeys(stored: Map<string, string[]>, folder: string): string[] {
  const prefix = `${folder}/`;
  const rests = [...stored.keys()]
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
  const children = rests.map((rest) =>
    rest.includes("/") ? `${rest.split("/")[0]}/` : rest,
  );
  return [...new Set(children)];
}

function fakeOpenBao(failWith?: { status: number; body: string }) {
  const requests: Recorded[] = [];
  const stored = new Map<string, string[]>();
  const answer = (method: string, url: URL, body: string): Response => {
    const path = url.pathname;
    if (method === "POST" && path.startsWith(dataRoute)) {
      const key = keyOf(path, dataRoute);
      const { data } = JSON.parse(body) as { data: { value: string } };
      const versions = [...(stored.get(key) ?? []), data.value];
      stored.set(key, versions);
      return json(200, { data: { version: versions.length } });
    }
    if (method === "GET" && path.startsWith(dataRoute)) {
      const versions = stored.get(keyOf(path, dataRoute));
      return versions === undefined
        ? json(404, { errors: [] })
        : json(200, { data: { data: { value: versions.at(-1) } } });
    }
    if (method === "GET" && path.startsWith(metadataRoute)) {
      const key = keyOf(path, metadataRoute);
      if (url.searchParams.get("list") === "true") {
        const keys = listKeys(stored, key);
        return keys.length === 0
          ? json(404, { errors: [] })
          : json(200, { data: { keys } });
      }
      const versions = stored.get(key);
      return versions === undefined
        ? json(404, { errors: [] })
        : json(200, {
            data: {
              versions: Object.fromEntries(
                versions.map((_, i) => [String(i + 1), {}]),
              ),
            },
          });
    }
    if (method === "DELETE" && path.startsWith(metadataRoute)) {
      stored.delete(keyOf(path, metadataRoute));
      return new Response(null, { status: 204 });
    }
    return json(404, { errors: [] });
  };
  const transport = vi.fn<Transport>(async (input, init) => {
    const url = new URL(input);
    const body = typeof init.body === "string" ? init.body : "";
    const token = new Headers(init.headers).get("X-Vault-Token");
    requests.push({
      method: init.method ?? "GET",
      url: url.pathname + url.search,
      token,
      body,
    });
    if (failWith !== undefined) {
      return new Response(failWith.body, { status: failWith.status });
    }
    if (token !== acmeToken) {
      return json(403, { errors: ["permission denied"] });
    }
    return answer(init.method ?? "GET", url, body);
  });
  return { transport, requests };
}

function storeWith(
  transport: Transport,
  token = () => acmeToken,
  flagOn = () => true,
) {
  return openBaoSecretStore({ address, token, transport, flagOn });
}

async function failureOf(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (!(error instanceof Error)) {
    throw new Error("expected the call to fail, but it succeeded");
  }
  return error.message;
}

test("writes the value only under the caller's suborg path in the KV v2 data path", async () => {
  const fake = fakeOpenBao();
  await storeWith(fake.transport).write("acme/billing/api-key", value);
  const writes = fake.requests.filter((r) => r.method === "POST");
  expect(writes.map((r) => r.url)).toEqual([
    "/v1/secret/data/acme/billing/api-key",
  ]);
});

test("sends the value in the request body and never in the URL", async () => {
  const fake = fakeOpenBao();
  await storeWith(fake.transport).write("acme/billing/api-key", value);
  const [write] = fake.requests.filter((r) => r.method === "POST");
  expect(write!.url).not.toContain(value);
  expect(JSON.parse(write!.body)).toEqual({ data: { value } });
});

test("returns the version that OpenBao gives each write", async () => {
  const fake = fakeOpenBao();
  const store = storeWith(fake.transport);
  expect(await store.write("acme/billing/api-key", value)).toEqual({
    version: 1,
  });
  expect(await store.write("acme/billing/api-key", value)).toEqual({
    version: 2,
  });
});

test("lists the names and versions of the suborg, and never reads a value", async () => {
  const fake = fakeOpenBao();
  const store = storeWith(fake.transport);
  await store.write("acme/billing/api-key", value);
  await store.write("acme/billing/api-key", value);
  fake.requests.length = 0;
  const listed = await store.list("acme");
  expect(listed).toEqual([{ name: "billing/api-key", versions: [1, 2] }]);
  for (const request of fake.requests) {
    expect(request.url).not.toContain(dataRoute);
  }
  expect(JSON.stringify(listed)).not.toContain(value);
});

test("lists an empty suborg as no secrets", async () => {
  const fake = fakeOpenBao();
  expect(await storeWith(fake.transport).list("acme")).toEqual([]);
});

test("refuses a path that leaves the suborg, and OpenBao is never called", async () => {
  const fake = fakeOpenBao();
  const store = storeWith(fake.transport);
  const message = await failureOf(store.write("acme/../globex/api-key", value));
  expect(message).toContain("must be <suborg>/<service>/<name>");
  await failureOf(store.write("acme//api-key", value));
  expect(fake.transport).not.toHaveBeenCalled();
});

test("refuses a write path that is not three segments, and OpenBao is never called", async () => {
  const fake = fakeOpenBao();
  const store = storeWith(fake.transport);
  const twoSegments = await failureOf(store.write("acme/api-key", value));
  expect(twoSegments).toContain("must be <suborg>/<service>/<name>");
  const fourSegments = await failureOf(
    store.write("acme/billing/api-key/extra", value),
  );
  expect(fourSegments).toContain("must be <suborg>/<service>/<name>");
  expect(fake.transport).not.toHaveBeenCalled();
});

test("refuses a list of a suborg path that is more than one segment, and OpenBao is never called", async () => {
  const fake = fakeOpenBao();
  const message = await failureOf(
    storeWith(fake.transport).list("acme/billing"),
  );
  expect(message).toContain("must be one name");
  expect(fake.transport).not.toHaveBeenCalled();
});

test("refuses a write and a list while the secrets-api flag is off, before the token or OpenBao is used", async () => {
  const fake = fakeOpenBao();
  const token = vi.fn(() => acmeToken);
  const store = storeWith(fake.transport, token, () => false);
  const written = await failureOf(store.write("acme/billing/api-key", value));
  expect(written).toContain("secrets-api");
  const listed = await failureOf(store.list("acme"));
  expect(listed).toContain("secrets-api");
  expect(token).not.toHaveBeenCalled();
  expect(fake.transport).not.toHaveBeenCalled();
});

test("takes the token from the injected function and sends it only in the header", async () => {
  const fake = fakeOpenBao();
  const token = vi.fn(() => acmeToken);
  await storeWith(fake.transport, token).write("acme/billing/api-key", value);
  expect(token).toHaveBeenCalled();
  for (const request of fake.requests) {
    expect(request.token).toBe(acmeToken);
    expect(request.url).not.toContain(acmeToken);
    expect(request.body).not.toContain(acmeToken);
  }
});

test("a value never reaches a log line, on a write that succeeds or one that fails", async () => {
  const levels = ["log", "info", "warn", "error", "debug"] as const;
  const spies = levels.map((level) => vi.spyOn(console, level));
  try {
    const fake = fakeOpenBao();
    await storeWith(fake.transport).write("acme/billing/api-key", value);
    await failureOf(
      storeWith(fakeOpenBao().transport, () => "token-wrong").write(
        "acme/billing/api-key",
        value,
      ),
    );
    for (const spy of spies) {
      for (const call of spy.mock.calls) {
        expect(JSON.stringify(call)).not.toContain(value);
      }
    }
  } finally {
    for (const spy of spies) {
      spy.mockRestore();
    }
  }
});

test("a refused write names the path and the status, and its error holds no value", async () => {
  const fake = fakeOpenBao({
    status: 500,
    body: `{"errors":["internal error while storing ${value}"]}`,
  });
  const message = await failureOf(
    storeWith(fake.transport).write("acme/billing/api-key", value),
  );
  expect(message).toContain("acme/billing/api-key");
  expect(message).toContain("status 500");
  expect(message).not.toContain(value);
});

test("a token of the wrong suborg is refused with an error that holds no value", async () => {
  const fake = fakeOpenBao();
  const message = await failureOf(
    storeWith(fake.transport, () => "token-wrong").write(
      "acme/billing/api-key",
      value,
    ),
  );
  expect(message).toContain("status 403");
  expect(message).toContain("capability");
  expect(message).not.toContain(value);
});

test("an OpenBao that cannot be reached gives an error that holds no value", async () => {
  const store = storeWith(async () => {
    throw new TypeError(`socket closed while sending ${value}`);
  });
  const message = await failureOf(store.write("acme/billing/api-key", value));
  expect(message).toContain("cannot be reached");
  expect(message).not.toContain(value);
});

test("deletes every version at the metadata path, and sends no value", async () => {
  const fake = fakeOpenBao();
  const store = storeWith(fake.transport);
  await store.write("acme/billing/api-key", value);
  await store.write("acme/billing/api-key", value);
  await store.delete("acme/billing/api-key");
  const deletes = fake.requests.filter((r) => r.method === "DELETE");
  expect(deletes.map((r) => r.url)).toEqual([
    "/v1/secret/metadata/acme/billing/api-key",
  ]);
  expect(deletes[0]!.body).toBe("");
  expect(await store.list("acme")).toEqual([]);
});

test("refuses a delete path that leaves the suborg, and OpenBao is never called", async () => {
  const fake = fakeOpenBao();
  const message = await failureOf(
    storeWith(fake.transport).delete("acme/../globex/api-key"),
  );
  expect(message).toContain("must be <suborg>/<service>/<name>");
  expect(fake.transport).not.toHaveBeenCalled();
});

test("refuses a delete while the secrets-api flag is off, before the token or OpenBao is used", async () => {
  const fake = fakeOpenBao();
  const token = vi.fn(() => acmeToken);
  const store = storeWith(fake.transport, token, () => false);
  const message = await failureOf(store.delete("acme/billing/api-key"));
  expect(message).toContain("secrets-api");
  expect(token).not.toHaveBeenCalled();
  expect(fake.transport).not.toHaveBeenCalled();
});

test("a refused delete names the path and the status, and its error holds no value", async () => {
  const fake = fakeOpenBao({ status: 403, body: value });
  const message = await failureOf(
    storeWith(fake.transport).delete("acme/billing/api-key"),
  );
  expect(message).toContain("acme/billing/api-key");
  expect(message).toContain("403");
  expect(message).not.toContain(value);
});
