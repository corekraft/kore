import { expect, test } from "vitest";
import { CheckAndSetRefused } from "./secrets-token-request.js";
import {
  address,
  fakeBao,
  json,
  oldValue,
  openBaoToken,
  otherRequestId,
  requestId,
  requestKey,
  storeAnswering,
  storeFor,
  value,
} from "./secrets-openbao-store-support.js";
import { openBaoSecretStore } from "./secrets-openbao-store.js";

const tokenPath = "/v1/kore-suborgs/subkeys/acme/kore-api-tokens/billing-sync";

test("writeToken flag off: every call refuses, and sends nothing", async () => {
  const bao = fakeBao();
  await expect(
    storeFor(bao, false).writeToken(
      "acme",
      "billing-sync",
      value,
      requestId,
      0,
    ),
  ).rejects.toThrow(/flag is off/);
  expect(bao.requests).toEqual([]);
});

test("writeToken stores the value and the request key in one write, at the expected version as its check-and-set", async () => {
  const bao = fakeBao();
  const result = await storeFor(bao).writeToken(
    "acme",
    "billing-sync",
    value,
    requestId,
    0,
  );
  expect(result).toEqual({ version: 1 });
  expect(bao.requests).toHaveLength(1);
  expect(bao.requests[0]?.path).toBe(
    "/v1/kore-suborgs/data/acme/kore-api-tokens/billing-sync",
  );
  expect(JSON.parse(bao.requests[0]?.body ?? "")).toEqual({
    data: { value, [requestKey]: "" },
    options: { cas: 0 },
  });
});

test("writeToken's version is readable through readTokenKeys, with the request key beside the value", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  await store.writeToken("acme", "billing-sync", value, requestId, 0);
  expect(await store.readTokenKeys("acme", "billing-sync")).toEqual({
    version: 1,
    keys: [requestKey, "value"],
  });
});

test("writeToken writes only at the expected version, so a second write at the same version is refused", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  await store.writeToken("acme", "billing-sync", value, requestId, 0);
  await expect(
    store.writeToken("acme", "billing-sync", oldValue, otherRequestId, 0),
  ).rejects.toBeInstanceOf(CheckAndSetRefused);
  expect(await store.readTokenKeys("acme", "billing-sync")).toEqual({
    version: 1,
    keys: [requestKey, "value"],
  });
});

test("writeToken names a check-and-set refusal as CheckAndSetRefused, and its error holds no value", async () => {
  const store = storeAnswering(async () =>
    json(400, {
      errors: ["check-and-set parameter did not match the current version"],
    }),
  );
  const error = await store
    .writeToken("acme", "billing-sync", value, requestId, 0)
    .catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(CheckAndSetRefused);
  expect((error as Error).message).not.toContain(value);
});

test("writeToken treats a 400 that is not a check-and-set refusal as a plain refusal", async () => {
  const store = storeAnswering(async () =>
    json(400, { errors: ["the request is malformed"] }),
  );
  const error = await store
    .writeToken("acme", "billing-sync", value, requestId, 0)
    .catch((caught: unknown) => caught);
  expect(error).not.toBeInstanceOf(CheckAndSetRefused);
  expect((error as Error).message).toMatch(/refused the write/);
});

test("writeToken refuses a request ID that is not a lower-case UUID, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  const cases = [
    "",
    "request-1",
    requestId.toUpperCase(),
    requestId.replaceAll("-", ""),
    value,
    `${requestId}/x`,
  ];
  for (const id of cases) {
    await expect(
      store.writeToken("acme", "billing-sync", value, id, 0),
    ).rejects.toThrow(/request ID/);
  }
  expect(bao.requests).toEqual([]);
});

test("writeToken refuses a token name or suborg that is not one segment, or a suborg with kore-, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  const cases: [string, string][] = [
    ["acme", "a/b"],
    ["acme", ".."],
    ["acme", ""],
    ["acme/x", "billing-sync"],
    ["kore-acme", "billing-sync"],
  ];
  for (const [suborg, name] of cases) {
    await expect(
      store.writeToken(suborg, name, value, requestId, 0),
    ).rejects.toThrow();
  }
  expect(bao.requests).toEqual([]);
});

test("writeToken refuses an expected version that is not a whole number from 0 up, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  for (const expectedVersion of [-1, 1.5]) {
    await expect(
      store.writeToken(
        "acme",
        "billing-sync",
        value,
        requestId,
        expectedVersion,
      ),
    ).rejects.toThrow(/expected version/);
  }
  expect(bao.requests).toEqual([]);
});

test("writeToken's check-and-set refusal says to read the current version of the token, then retry at that version", async () => {
  const store = storeAnswering(async () =>
    json(400, {
      errors: ["check-and-set parameter did not match the current version"],
    }),
  );
  const error = await store
    .writeToken("acme", "billing-sync", value, requestId, 0)
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toContain(
    "Read the current version of the token, then retry at that version.",
  );
});

test("writeToken refuses an answer with no numeric version, and says to read the current version before a retry", async () => {
  for (const body of [{}, { data: {} }]) {
    const store = storeAnswering(async () => json(200, body));
    await expect(
      store.writeToken("acme", "billing-sync", value, requestId, 0),
    ).rejects.toThrow(
      /without a numeric version\..*read the current version of the token before a retry/,
    );
  }
});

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

test("readTokenKeys names the refusal of OpenBao with its error text, and its error holds no token", async () => {
  const store = storeAnswering(async () =>
    json(500, { errors: [`the token ${openBaoToken} is in this answer`] }),
  );
  const error = await store
    .readTokenKeys("acme", "billing-sync")
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toMatch(/refused the read/);
  expect((error as Error).message).toContain("is in this answer");
  expect((error as Error).message).toContain("[redacted]");
  expect((error as Error).message).not.toContain(openBaoToken);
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
  const store = storeAnswering(async () =>
    json(200, { data: { subkeys: { value: null } } }),
  );
  await expect(store.readTokenKeys("acme", "billing-sync")).rejects.toThrow(
    /acme\/kore-api-tokens\/billing-sync/,
  );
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

test("the token methods refuse a suborg that the store does not serve, and send no request", async () => {
  const bao = fakeBao();
  const store = openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => true,
    transport: bao.transport,
    suborg: "acme",
  });
  await expect(
    store.writeToken("globex", "billing-sync", value, requestId, 0),
  ).rejects.toThrow(/serves the suborg acme/);
  await expect(store.readTokenKeys("globex", "billing-sync")).rejects.toThrow(
    /serves the suborg acme/,
  );
  await expect(store.listTokens("globex")).rejects.toThrow(
    /serves the suborg acme/,
  );
  expect(bao.requests).toEqual([]);
  expect(await store.listTokens("acme")).toEqual([]);
});
