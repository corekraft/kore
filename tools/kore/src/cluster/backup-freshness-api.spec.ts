import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { request } from "node:https";
import { beforeEach, expect, test, vi } from "vitest";
import {
  inClusterApiRequest,
  inClusterFreshnessStore,
} from "./backup-freshness-api.js";
import { freshnessStore } from "./backup-freshness-store.js";
import { freshnessConfigMap, freshnessNamespace } from "./backup-records.js";

vi.mock("node:fs/promises");
vi.mock("node:https");
vi.mock("./backup-freshness-store.js");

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

test("a request that the API server does not answer within the limit is ended, and rejects with the limit as its cause", async () => {
  vi.useFakeTimers();
  try {
    const req = new EventEmitter() as EventEmitter & {
      end: () => void;
      destroy: (error?: Error) => void;
    };
    req.end = vi.fn();
    req.destroy = vi.fn();
    vi.mocked(request).mockReturnValue(req as never);

    const outcome = expect(
      inClusterApiRequest(ENV, 5_000)("GET", PATH),
    ).rejects.toThrow(
      "the API server did not answer within 5 seconds, so the request was ended: check that the API server is up and that the watcher pod can reach it; the next scrape tries again",
    );
    await vi.advanceTimersByTimeAsync(5_000);

    await outcome;
    expect(req.destroy).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
