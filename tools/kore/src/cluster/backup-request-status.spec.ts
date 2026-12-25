import { describe, expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { expectOk, serveBackupRequests } from "./backup-request.js";

const requests = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const jobs = "/apis/batch/v1/namespaces/kore-backup/jobs";
const jobName = "kore-backup-daily-request-auth--nonprod";

const json = (status: number, body: unknown): ApiResponse => ({
  status,
  body: JSON.stringify(body),
});
const request = () => ({
  metadata: {
    name: "auth-backup",
    namespace: "auth--nonprod",
    resourceVersion: "7",
  },
});

test("writes the status with the resourceVersion that the request was read with", async () => {
  const puts: unknown[] = [];
  const api: ApiRequest = async (method, path, body) => {
    if (method === "PUT") {
      puts.push(body);
      return json(200, {});
    }
    if (method === "GET" && path === requests) {
      return json(200, { items: [request()] });
    }
    if (method === "GET" && path === jobs) {
      return json(200, { items: [] });
    }
    return json(404, { message: "not found" });
  };

  await serveBackupRequests({
    request: api,
    start: vi.fn(async () => ({ job: jobName, uid: "uid-new" })),
  });

  expect((puts[0] as { metadata: unknown }).metadata).toEqual({
    name: "auth-backup",
    namespace: "auth--nonprod",
    resourceVersion: "7",
  });
});

test("names the fix, and writes no status, when the fixed Job's body is not JSON", async () => {
  const calls: { method: string; path: string }[] = [];
  const api: ApiRequest = async (method, path) => {
    calls.push({ method, path });
    if (method === "GET" && path === requests) {
      return json(200, { items: [request()] });
    }
    if (method === "GET" && path === `${jobs}/${jobName}`) {
      return { status: 200, body: "<html>proxy error</html>" };
    }
    return json(200, { items: [] });
  };

  await expect(
    serveBackupRequests({
      request: api,
      start: vi.fn(async () => ({ job: jobName, uid: "uid-new" })),
    }),
  ).rejects.toThrow("did not return JSON");
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
});

test("names the call and the fix, and writes no status, when the list of requests is not JSON", async () => {
  const calls: { method: string; path: string }[] = [];
  const api: ApiRequest = async (method, path) => {
    calls.push({ method, path });
    return { status: 200, body: "<html>proxy error</html>" };
  };

  await expect(
    serveBackupRequests({
      request: api,
      start: vi.fn(async () => ({ job: jobName, uid: "uid-new" })),
    }),
  ).rejects.toThrow(
    "listing the backup requests did not return JSON, so the requests cannot be read: check that the API server answers this path with JSON, then the next pass retries",
  );
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
});

describe("the message of a failed HTTP call names the fix", () => {
  test.each([
    [403, "ClusterRole"],
    [404, "apply the platform config that ships it"],
    [409, "read the object again"],
    [500, "retry the pass"],
  ])("for HTTP %i the message says %s", (status, fix) => {
    expect(() =>
      expectOk(json(status, { message: "x" }), "listing the backup jobs"),
    ).toThrow(fix);
  });
});

test("lets a failed listing of the Jobs propagate with no status written, so the next pass retries the request", async () => {
  const calls: { method: string; path: string }[] = [];
  const api: ApiRequest = async (method, path) => {
    calls.push({ method, path });
    if (path === requests) {
      return json(200, { items: [request()] });
    }
    return json(503, { message: "unavailable" });
  };

  await expect(
    serveBackupRequests({
      request: api,
      start: vi.fn(async () => ({ job: jobName, uid: "uid-new" })),
    }),
  ).rejects.toThrow("HTTP 503");
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
});
