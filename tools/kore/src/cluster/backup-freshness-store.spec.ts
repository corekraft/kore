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

test("a write the keep check holds back leaves the stored record in place, and sends no write", async () => {
  const existing = {
    metadata: { name: CONFIG_MAP, namespace: NAMESPACE, resourceVersion: "7" },
    data: { "pg-main": RECORD },
  };
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValue({ status: 200, body: JSON.stringify(existing) });

  await store(request).put(
    "pg-main",
    '{"database":"pg-main","time":"new"}',
    () => false,
  );

  expect(request).toHaveBeenCalledTimes(1);
});

test("a write the check allows hands the check the stored record, and writes over the version it read", async () => {
  const existing = {
    metadata: { name: CONFIG_MAP, namespace: NAMESPACE, resourceVersion: "7" },
    data: { "pg-main": RECORD },
  };
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValueOnce({ status: 200, body: JSON.stringify(existing) })
    .mockResolvedValueOnce({ status: 200, body: "" });
  const check = vi.fn(() => true);

  await store(request).put("pg-main", RECORD, check);

  expect(check).toHaveBeenCalledWith(RECORD);
  expect(request).toHaveBeenNthCalledWith(2, "PUT", PATH, {
    ...existing,
    data: { "pg-main": RECORD },
  });
});

test("a write over no stored record does not call the check, and writes as before", async () => {
  const request = vi
    .fn<ApiRequest>()
    .mockResolvedValueOnce({ status: 200, body: JSON.stringify({ data: {} }) })
    .mockResolvedValueOnce({ status: 200, body: "" });
  const check = vi.fn(() => false);

  await store(request).put("pg-main", RECORD, check);

  expect(check).not.toHaveBeenCalled();
  expect(request).toHaveBeenNthCalledWith(
    2,
    "PUT",
    PATH,
    expect.objectContaining({ data: { "pg-main": RECORD } }),
  );
});

test("a stored record that the check cannot read names the ConfigMap, its namespace, the key and the repair", async () => {
  const request = vi.fn<ApiRequest>().mockResolvedValue({
    status: 200,
    body: JSON.stringify({ data: { "pg-main": "not a record" } }),
  });
  const check = (stored: string) => {
    JSON.parse(stored);
    return true;
  };

  await expect(store(request).put("pg-main", RECORD, check)).rejects.toThrow(
    `the stored freshness record for pg-main in ConfigMap ${CONFIG_MAP} in ${NAMESPACE} could not be compared with the new record, because it is not readable (`,
  );
  await expect(store(request).put("pg-main", RECORD, check)).rejects.toThrow(
    `Remove the key pg-main from ConfigMap ${CONFIG_MAP} in ${NAMESPACE}, then run the backup again so it writes its record`,
  );
  expect(request).toHaveBeenCalledTimes(2);
});
