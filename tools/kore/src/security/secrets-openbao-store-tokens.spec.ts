import { expect, test } from "vitest";
import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";

const address = "https://openbao.test:8200";
const dataRoute = "/v1/kore-suborgs/data/";
const metadataRoute = "/v1/kore-suborgs/metadata/";
const subkeysRoute = "/v1/kore-suborgs/subkeys/";
const value = ["value", "under", "test"].join("-");
const oldValue = ["value", "before", "test"].join("-");
const openBaoToken = ["openbao", "test"].join("-");
const tokenPath = "/v1/kore-suborgs/subkeys/acme/kore-api-tokens/billing-sync";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function keyOf(path: string, route: string): string {
  return decodeURIComponent(path.slice(route.length));
}

function childrenOf(
  stored: Map<string, Record<string, string>[]>,
  folder: string,
): string[] {
  const prefix = `${folder}/`;
  const rests = [...stored.keys()]
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
  const children = rests.map((rest) =>
    rest.includes("/") ? `${rest.split("/")[0]}/` : rest,
  );
  return [...new Set(children)];
}

type Stored = Map<string, Record<string, string>[]>;

function answerWrite(stored: Stored, key: string, body: string): Response {
  const { data } = JSON.parse(body) as { data: Record<string, string> };
  const versions = [...(stored.get(key) ?? []), data];
  stored.set(key, versions);
  return json(200, { data: { version: versions.length } });
}

function answerSubkeys(stored: Stored, key: string): Response {
  const versions = stored.get(key);
  const current = versions?.at(-1);
  if (versions === undefined || current === undefined) {
    return json(404, { errors: [] });
  }
  return json(200, {
    data: {
      metadata: { version: versions.length },
      subkeys: Object.fromEntries(Object.keys(current).map((k) => [k, null])),
    },
  });
}

function answerMetadata(stored: Stored, key: string, list: boolean): Response {
  if (list) {
    const keys = childrenOf(stored, key);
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
            versions.map((_, index) => [String(index + 1), {}]),
          ),
        },
      });
}

function answer(stored: Stored, url: URL, method: string, body: string) {
  if (method === "POST" && url.pathname.startsWith(dataRoute)) {
    return answerWrite(stored, keyOf(url.pathname, dataRoute), body);
  }
  if (method === "GET" && url.pathname.startsWith(subkeysRoute)) {
    return answerSubkeys(stored, keyOf(url.pathname, subkeysRoute));
  }
  if (method === "GET" && url.pathname.startsWith(metadataRoute)) {
    return answerMetadata(
      stored,
      keyOf(url.pathname, metadataRoute),
      url.searchParams.get("list") === "true",
    );
  }
  return json(404, { errors: [] });
}

function fakeBao() {
  const requests: { method: string; path: string; body: string }[] = [];
  const stored: Stored = new Map();
  const transport: Transport = async (input, init) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? init.body : "";
    requests.push({ method, path: url.pathname, body });
    return answer(stored, url, method, body);
  };
  const seed = (key: string, data: Record<string, string>) => {
    stored.set(key, [...(stored.get(key) ?? []), data]);
  };
  return { transport, requests, seed };
}

function storeFor(bao: ReturnType<typeof fakeBao>, flagOn = true) {
  return openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => flagOn,
    transport: bao.transport,
  });
}

test("readTokenKeys reads the subkeys of the current version, and returns key names with no value", async () => {
  const bao = fakeBao();
  bao.seed("acme/kore-api-tokens/billing-sync", { value: oldValue });
  bao.seed("acme/kore-api-tokens/billing-sync", { value });
  const result = await storeFor(bao).readTokenKeys("acme", "billing-sync");
  expect(result).toEqual({ version: 2, keys: ["value"] });
  expect(JSON.stringify(result)).not.toContain(value);
  expect(bao.requests).toEqual([{ method: "GET", path: tokenPath, body: "" }]);
});

test("readTokenKeys answers nothing for a token that holds no version", async () => {
  expect(
    await storeFor(fakeBao()).readTokenKeys("acme", "billing-sync"),
  ).toBeUndefined();
});

test("readTokenKeys names the refusal of OpenBao, and its error holds no value", async () => {
  const transport: Transport = async () =>
    json(500, { errors: [`the value ${value} is in this answer`] });
  const store = openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => true,
    transport,
  });
  const error = await store
    .readTokenKeys("acme", "billing-sync")
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toMatch(/refused the read/);
  expect((error as Error).message).not.toContain(value);
});

test("readTokenKeys refuses a suborg that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  await expect(
    storeFor(bao).readTokenKeys("kore-acme", "billing-sync"),
  ).rejects.toThrow(/starts with kore-/);
  expect(bao.requests).toEqual([]);
});

test("readTokenKeys refuses a token name or suborg that is not one segment, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  const cases: [string, string][] = [
    ["acme", "a/b"],
    ["acme", ".."],
    ["acme", ""],
    ["acme/x", "billing-sync"],
  ];
  for (const [suborg, name] of cases) {
    await expect(store.readTokenKeys(suborg, name)).rejects.toThrow();
  }
  expect(bao.requests).toEqual([]);
});

test("readTokenKeys refuses an answer that gives no version, and names the path", async () => {
  const transport: Transport = async () =>
    json(200, { data: { subkeys: { value: null } } });
  const store = openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => true,
    transport,
  });
  await expect(store.readTokenKeys("acme", "billing-sync")).rejects.toThrow(
    /acme\/kore-api-tokens\/billing-sync/,
  );
});

test("the general write refuses a service that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  await expect(
    store.write("acme/kore-api-tokens/billing-sync", value),
  ).rejects.toThrow(/reserves for API tokens/);
  await expect(store.write("acme/kore-other/key", value)).rejects.toThrow(
    /reserves for API tokens/,
  );
  expect(bao.requests).toEqual([]);
});

test("the general write refuses a suborg that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  await expect(
    storeFor(bao).write("kore-acme/billing/api-key", value),
  ).rejects.toThrow(/starts with kore-/);
  expect(bao.requests).toEqual([]);
});

test("the general write still writes a service that does not start with kore-", async () => {
  const bao = fakeBao();
  const result = await storeFor(bao).write("acme/billing/api-key", value);
  expect(result).toEqual({ version: 1 });
  expect(bao.requests).toHaveLength(1);
});

test("the general list leaves out the entries of kore- services, and keeps the others", async () => {
  const bao = fakeBao();
  bao.seed("acme/kore-api-tokens/billing-sync", { value });
  bao.seed("acme/billing/api-key", { value });
  const names = (await storeFor(bao).list("acme")).map(
    (summary) => summary.name,
  );
  expect(names).toEqual(["billing/api-key"]);
});

test("the general list refuses a suborg that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  await expect(storeFor(bao).list("kore-acme")).rejects.toThrow(
    /starts with kore-/,
  );
  expect(bao.requests).toEqual([]);
});

test("listTokens lists the token names of its suborg, without the service prefix", async () => {
  const bao = fakeBao();
  bao.seed("acme/kore-api-tokens/billing-sync", { value });
  bao.seed("acme/kore-api-tokens/audit-sync", { value });
  bao.seed("acme/billing/api-key", { value });
  const names = (await storeFor(bao).listTokens("acme"))
    .map((summary) => summary.name)
    .sort();
  expect(names).toEqual(["audit-sync", "billing-sync"]);
});

test("listTokens answers nothing for a suborg that holds no token", async () => {
  expect(await storeFor(fakeBao()).listTokens("globex")).toEqual([]);
});

test("the token reads refuse every call while the secrets flag is off, and send nothing", async () => {
  const bao = fakeBao();
  const store = storeFor(bao, false);
  await expect(store.readTokenKeys("acme", "billing-sync")).rejects.toThrow(
    /flag is off/,
  );
  await expect(store.listTokens("acme")).rejects.toThrow(/flag is off/);
  expect(bao.requests).toEqual([]);
});
