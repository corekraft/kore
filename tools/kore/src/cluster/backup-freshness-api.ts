import { readFile } from "node:fs/promises";
import { request, type RequestOptions } from "node:https";
import {
  freshnessStore,
  type ApiRequest,
  type ApiResponse,
  type FreshnessStore,
} from "./backup-freshness-store.js";
import { openbaoSnapshotRecordOf } from "./backup-freshness.js";
import type { OpenBaoSnapshotDeps } from "./backup-openbao.js";
import { freshnessConfigMap, freshnessNamespace } from "./backup-records.js";

const serviceAccountDirectory = "/var/run/secrets/kubernetes.io/serviceaccount";

export function inClusterApiRequest(
  env: NodeJS.ProcessEnv,
  limitMilliseconds?: number,
): ApiRequest {
  return async (method, path, body) => {
    const host = env["KUBERNETES_SERVICE_HOST"];
    if (host === undefined) {
      throw new Error(
        "KUBERNETES_SERVICE_HOST is not set, so the freshness record cannot reach the API server; Kubernetes sets it in every pod, so run the backup job in its cluster",
      );
    }
    const [token, ca] = await Promise.all([
      readFile(`${serviceAccountDirectory}/token`, "utf8"),
      readFile(`${serviceAccountDirectory}/ca.crt`, "utf8"),
    ]);
    return await send(
      {
        hostname: host,
        port: env["KUBERNETES_SERVICE_PORT"] ?? "443",
        path,
        method,
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json",
        },
        ca,
      },
      body,
      limitMilliseconds,
    );
  };
}

function send(
  options: RequestOptions,
  body: unknown,
  limitMilliseconds?: number,
): Promise<ApiResponse> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outgoing = request(options, (response) => {
      let text = "";
      response.on("data", (chunk: Buffer) => {
        text += chunk.toString();
      });
      response.on("end", () => {
        clearTimeout(timer);
        resolve({ status: response.statusCode ?? 0, body: text });
      });
      response.on("error", reject);
    });
    if (limitMilliseconds !== undefined) {
      timer = setTimeout(() => {
        const error = new Error(
          `the API server did not answer within ${limitMilliseconds / 1000} seconds, so the request was ended: check that the API server is up and that the watcher pod can reach it; the next scrape tries again`,
        );
        reject(error);
        outgoing.destroy(error);
      }, limitMilliseconds);
    }
    outgoing.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

export function inClusterFreshnessStore(
  env: NodeJS.ProcessEnv,
): FreshnessStore {
  return freshnessStore({
    namespace: freshnessNamespace,
    configMap: freshnessConfigMap,
    request: inClusterApiRequest(env),
  });
}

export function openbaoSnapshotRecorderOf(
  env: NodeJS.ProcessEnv,
): NonNullable<OpenBaoSnapshotDeps["record"]> {
  const store = inClusterFreshnessStore(env);
  return async (manifest, body) => {
    const record = openbaoSnapshotRecordOf(manifest, body);
    const runTime = Date.parse(record.time);
    await store.put(record.database, JSON.stringify(record), (stored) => {
      const storedTime = Date.parse(
        (JSON.parse(stored) as { time?: string }).time ?? "",
      );
      return Number.isNaN(storedTime) || storedTime <= runTime;
    });
  };
}
