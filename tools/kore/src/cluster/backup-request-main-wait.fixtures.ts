import { vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import type { ClientOptions } from "./backup-request-main.js";

export const namespace = "auth--nonprod";
export const name = "release-backup";
export const requestPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${name}`;
export const listPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests`;
export const waitLimitMilliseconds = 90 * 60 * 1000;
export const pauseMilliseconds = 30 * 1000;

export function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

export function requestWithPhase(phase: string, message?: string): ApiResponse {
  return json(200, {
    metadata: { name, namespace },
    status: message === undefined ? { phase } : { phase, message },
  });
}

export function scripted(
  gets: (ApiResponse | Error)[],
  deleteResponse = json(200, {}),
  postResponse: ApiResponse | Error = json(201, {}),
) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let next = 0;
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "POST" && path === listPath) {
      if (postResponse instanceof Error) {
        throw postResponse;
      }
      return postResponse;
    }
    if (method === "DELETE" && path === requestPath) {
      return deleteResponse;
    }
    if (method === "GET" && path === requestPath) {
      const response = gets[Math.min(next, gets.length - 1)];
      next += 1;
      if (response instanceof Error) {
        throw response;
      }
      return response ?? json(404, {});
    }
    return json(404, { message: "not found" });
  });
  return { request, calls };
}

export function fakeClock() {
  let now = Date.parse("2026-12-18T10:00:00Z");
  const printed: string[] = [];
  const pause = vi.fn(async (milliseconds: number) => {
    now += milliseconds;
  });
  return {
    pause,
    text: () => printed.join("\n"),
    clock: () => now,
    print: (line: string) => {
      printed.push(line);
    },
  };
}

export function optionsWith(
  request: ApiRequest,
  time: ReturnType<typeof fakeClock>,
): ClientOptions {
  return {
    namespace,
    name,
    clusters: ["auth-cluster"],
    request,
    now: time.clock,
    pause: time.pause,
    print: time.print,
  };
}

export function deletesAfterLastGet(calls: { method: string }[]): boolean {
  const methods = calls.map((call) => call.method);
  const deleteCount = methods.filter((method) => method === "DELETE").length;
  return (
    deleteCount === 1 &&
    methods.at(-1) === "DELETE" &&
    methods.lastIndexOf("GET") < methods.length - 1
  );
}
