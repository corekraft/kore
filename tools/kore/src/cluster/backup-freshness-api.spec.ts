import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { request } from "node:https";
import { beforeEach, expect, test, vi } from "vitest";
import {
  inClusterApiRequest,
  inClusterFreshnessStore,
  openbaoSnapshotRecorderOf,
} from "./backup-freshness-api.js";
import { openbaoSnapshotRecordOf } from "./backup-freshness.js";
import { freshnessStore } from "./backup-freshness-store.js";
import { freshnessConfigMap, freshnessNamespace } from "./backup-records.js";
import type { OpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";

vi.mock("node:fs/promises");
vi.mock("node:https");
vi.mock("./backup-freshness-store.js");
vi.mock("./backup-freshness.js");

const ENV = { KUBERNETES_SERVICE_HOST: "10.43.0.1" };
const PATH =
  "/api/v1/namespaces/kore-backup-freshness/configmaps/kore-backup-freshness";

function answer(status: number, text: string) {
  const req = new EventEmitter() as EventEmitter & {
    write: (chunk: string) => boolean;
    end: (chunk?: string) => void;
  };
  const response = new EventEmitter() as EventEmitter & { statusCode: number };
  response.statusCode = status;
  vi.mocked(request).mockImplementation(((
    _options: unknown,
    callback: (response: unknown) => void,
  ) => {
    callback(response);
    return req;
  }) as unknown as typeof request);
  req.end = (chunk?: string) => {
    if (chunk !== undefined) {
      sent.push(chunk);
    }
    response.emit("data", Buffer.from(text));
    response.emit("end");
  };
  req.write = () => true;
  return req;
}

const sent: string[] = [];

beforeEach(() => {
  sent.length = 0;
  vi.mocked(readFile).mockImplementation((async (path: unknown) =>
    String(path).endsWith("/token") ? "TOKEN" : "CA") as never);
});

test("a request to the API server carries the service account token and verifies the cluster's certificate authority", async () => {
  answer(200, '{"ok":true}');

  const response = await inClusterApiRequest(ENV)("GET", PATH);

  expect(request).toHaveBeenCalledWith(
    {
      hostname: "10.43.0.1",
      port: "443",
      path: PATH,
      method: "GET",
      headers: {
        authorization: "Bearer TOKEN",
        accept: "application/json",
      },
      ca: "CA",
    },
    expect.any(Function),
  );
  expect(response).toEqual({ status: 200, body: '{"ok":true}' });
});

test("a request with a body sends it as JSON, and a refused status is returned for the store to name", async () => {
  answer(403, "forbidden");

  const response = await inClusterApiRequest(ENV)("POST", PATH, { a: 1 });

  expect(sent).toEqual(['{"a":1}']);
  expect(response).toEqual({ status: 403, body: "forbidden" });
});

test("the in-cluster freshness store writes the freshness ConfigMap in its namespace, through the in-cluster request", () => {
  inClusterFreshnessStore(ENV);

  expect(freshnessStore).toHaveBeenCalledWith({
    namespace: freshnessNamespace,
    configMap: freshnessConfigMap,
    request: expect.any(Function),
  });
});

test("a request outside a cluster names the variable Kubernetes sets for the API server's address", async () => {
  await expect(inClusterApiRequest({})("GET", PATH)).rejects.toThrow(
    "KUBERNETES_SERVICE_HOST is not set, so the freshness record cannot reach the API server; Kubernetes sets it in every pod, so run the backup job in its cluster",
  );
  expect(request).not.toHaveBeenCalled();
});

const MANIFEST = {
  contents: { cluster: "openbao" },
} as unknown as OpenBaoSnapshotManifest;
const BODY = Buffer.from("armored snapshot");
const RECORD = {
  database: "openbao",
  manifestDigest: "manifest-digest",
  sizeBytes: 12,
  time: "2026-11-23T04:05:06.000Z",
  uploadDigest: "upload-digest",
  uploadSizeBytes: 16,
};

test("the snapshot recorder stores the record under the cluster key, as the record names it", async () => {
  const put = vi.fn(async () => undefined);
  vi.mocked(freshnessStore).mockReturnValue({ put });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY);

  expect(openbaoSnapshotRecordOf).toHaveBeenCalledWith(MANIFEST, BODY);
  expect(put).toHaveBeenCalledWith("openbao", JSON.stringify(RECORD));
});

test("a refused write of the snapshot record rejects, so the run does not report a record that was not stored", async () => {
  vi.mocked(freshnessStore).mockReturnValue({
    put: vi.fn(async () => {
      throw new Error("the freshness store refused the write");
    }),
  });
  vi.mocked(openbaoSnapshotRecordOf).mockReturnValue(RECORD);

  await expect(openbaoSnapshotRecorderOf(ENV)(MANIFEST, BODY)).rejects.toThrow(
    "the freshness store refused the write",
  );
});
