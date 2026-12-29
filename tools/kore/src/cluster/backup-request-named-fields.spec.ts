import { expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { serveBackupRequests } from "./backup-request.js";

const requests = "/apis/backup.kore.dev/v1alpha1/backuprequests";
const jobs = "/apis/batch/v1/namespaces/kore-backup/jobs";
const statusPath =
  "/apis/backup.kore.dev/v1alpha1/namespaces/auth--nonprod/backuprequests/auth-backup/status";

const json = (status: number, body: unknown): ApiResponse => ({
  status,
  body: JSON.stringify(body),
});

function requestWith(spec: Record<string, unknown>) {
  return {
    metadata: {
      name: "auth-backup",
      namespace: "auth--nonprod",
      resourceVersion: "7",
      uid: "uid-request",
    },
    spec,
  };
}

function serve(spec: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const start = vi.fn(async () => ({
    job: "kore-backup-daily-request-auth--nonprod",
    uid: "uid-new",
    created: true,
  }));
  const api: ApiRequest = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "GET" && path === requests) {
      return json(200, { items: [requestWith(spec)] });
    }
    if (method === "GET" && path === jobs) {
      return json(200, { items: [] });
    }
    if (method === "GET" && path.startsWith(`${jobs}/`)) {
      return json(404, { message: "not found" });
    }
    if (method === "PUT" && path === statusPath) {
      return json(200, {});
    }
    return json(404, { message: `no route for ${method} ${path}` });
  };
  return {
    outcome: serveBackupRequests({ request: api, start }),
    calls,
    start,
  };
}

test("starts the run for a request with the empty spec the client sends, because a request names no database", async () => {
  const { outcome, start, calls } = serve({});

  expect((await outcome).served[0]!.phase).toBe("Started");
  expect(start).toHaveBeenCalledOnce();
  expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
    status: { phase: "Started" },
  });
});

test("refuses a request that sets spec.clusters, and names the field and the fix", async () => {
  const { outcome, start, calls } = serve({ clusters: ["auth-cluster"] });

  const served = (await outcome).served[0]!;
  expect(served.phase).toBe("Refused");
  expect(served.message).toContain("sets clusters");
  expect(served.message).toContain("remove those fields");
  expect(start).not.toHaveBeenCalled();
  expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
    status: { phase: "Refused" },
  });
});
