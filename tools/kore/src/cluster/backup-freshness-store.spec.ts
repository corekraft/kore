import { expect, test, vi } from "vitest";
import { freshnessStore, type ApiRequest } from "./backup-freshness-store.js";

const NAMESPACE = "kore-backup-freshness";
const CONFIG_MAP = "kore-backup-freshness";
const PATH = `/api/v1/namespaces/${NAMESPACE}/configmaps/${CONFIG_MAP}`;
const COLLECTION = `/api/v1/namespaces/${NAMESPACE}/configmaps`;
const RECORD = '{"database":"pg-main"}';

function store(request: ApiRequest) {
  return freshnessStore({
    namespace: NAMESPACE,
    configMap: CONFIG_MAP,
    request,
  });
}

test("the first record creates the ConfigMap in the freshness namespace with the record under its database key", async () => {
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValueOnce({ status: 404, body: "" })
    .mockResolvedValueOnce({ status: 201, body: "" });

  await store(request).put("pg-main", RECORD);

  expect(request).toHaveBeenNthCalledWith(2, "POST", COLLECTION, {
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: { name: CONFIG_MAP, namespace: NAMESPACE },
    data: { "pg-main": RECORD },
  });
});

test("a later record keeps the other databases' records and writes back the version it read", async () => {
  const existing = {
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: { name: CONFIG_MAP, namespace: NAMESPACE, resourceVersion: "7" },
    data: { "keycloak-db": '{"database":"keycloak-db"}' },
  };
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValueOnce({ status: 200, body: JSON.stringify(existing) })
    .mockResolvedValueOnce({ status: 200, body: "" });

  await store(request).put("pg-main", RECORD);

  expect(request).toHaveBeenNthCalledWith(2, "PUT", PATH, {
    ...existing,
    data: {
      "keycloak-db": '{"database":"keycloak-db"}',
      "pg-main": RECORD,
    },
  });
});

test("a write the API answers with a conflict names the status and says to rerun the backup, without blaming the Role", async () => {
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValueOnce({ status: 200, body: JSON.stringify({ data: {} }) })
    .mockResolvedValueOnce({ status: 409, body: "conflict" });

  await expect(store(request).put("pg-main", RECORD)).rejects.toThrow(
    `updating the freshness record ConfigMap ${CONFIG_MAP} in ${NAMESPACE} failed with HTTP 409: conflict. The backup is stored, but its freshness record is missing: fix the API error above, then write the record or run a new backup`,
  );
});

test("a read the API refuses names the ConfigMap, its namespace and the verbs the job's Role grants", async () => {
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValue({ status: 403, body: "forbidden" });

  await expect(store(request).put("pg-main", RECORD)).rejects.toThrow(
    `reading the freshness record ConfigMap ${CONFIG_MAP} in ${NAMESPACE} failed with HTTP 403: forbidden. The backup job's Role in ${NAMESPACE} must grant get, create and update on ConfigMaps there`,
  );
  expect(request).toHaveBeenCalledTimes(1);
});

test("a read of a stored record returns the record under its database key", async () => {
  const request = vi.fn<ApiRequest>().mockResolvedValue({
    status: 200,
    body: JSON.stringify({ data: { "pg-main": RECORD } }),
  });

  await expect(store(request).get("pg-main")).resolves.toBe(RECORD);
});

test("a read of a database with no stored record returns no record, and the read writes nothing", async () => {
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValue({ status: 200, body: JSON.stringify({ data: {} }) });

  await expect(store(request).get("pg-main")).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
});

test("a read of a ConfigMap that does not exist yet returns no record", async () => {
  const request = vi.fn<ApiRequest>().mockResolvedValue({
    status: 404,
    body: "",
  });

  await expect(store(request).get("pg-main")).resolves.toBeUndefined();
});
