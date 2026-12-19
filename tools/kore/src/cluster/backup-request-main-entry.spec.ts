import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  isEntryPoint,
  runClientCommand,
  runEntryPoint,
} from "./backup-request-main.js";

const namespace = "auth--nonprod";
const name = "release-backup";
const requestPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${name}`;
const listPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests`;
const flags = [
  "--request",
  name,
  "--namespace",
  namespace,
  "--clusters",
  "auth-cluster",
];

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function requestWithPhase(phase: string): ApiResponse {
  return json(200, { metadata: { name, namespace }, status: { phase } });
}

function scripted(gets: ApiResponse[]) {
  let next = 0;
  const calls: { method: string; path: string }[] = [];
  const request = vi.fn<ApiRequest>(async (method, path) => {
    calls.push({ method, path });
    if (method === "POST" && path === listPath) {
      return json(201, {});
    }
    if (method === "DELETE" && path === requestPath) {
      return json(200, {});
    }
    if (method === "GET" && path === requestPath) {
      const response = gets[Math.min(next, gets.length - 1)];
      next += 1;
      return response ?? json(404, {});
    }
    return json(404, {});
  });
  return { request, calls };
}

function fakeClock() {
  let now = Date.parse("2026-12-18T10:00:00Z");
  const printed: string[] = [];
  return {
    pause: vi.fn(async (milliseconds: number) => {
      now += milliseconds;
    }),
    printed,
    clock: () => now,
    print: (line: string) => {
      printed.push(line);
    },
  };
}

function depsFor(request: ApiRequest, time: ReturnType<typeof fakeClock>) {
  return { request, now: time.clock, pause: time.pause, print: time.print };
}

describe("runClientCommand", () => {
  test("prints the fix and exits 1 when an input is missing, and sends no request", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);

    const exitCode = await runClientCommand(
      ["--request", name],
      {},
      { request, now: time.clock, pause: time.pause, print: time.print },
    );

    expect(exitCode).toBe(1);
    expect(time.printed.join("\n")).toContain(
      "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("runEntryPoint", () => {
  test("sets the exit code to 1 and prints the fix when an input is missing, and sends no request", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);
    const codes: number[] = [];

    await runEntryPoint(
      ["--request", name],
      {},
      (code) => codes.push(code),
      () => depsFor(request, time),
    );

    expect(codes).toEqual([1]);
    expect(time.printed.join("\n")).toContain(
      "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("runEntryPoint's exit code", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("sets the exit code to 1 once and prints the error when building the dependencies throws", async () => {
    const codes: number[] = [];
    const printed = vi.spyOn(console, "error").mockImplementation(() => {});

    await runEntryPoint(
      flags,
      {},
      (code) => codes.push(code),
      () => {
        throw new Error("no service account token at /var/run/secrets");
      },
    );

    expect(codes).toEqual([1]);
    expect(printed).toHaveBeenCalledWith(
      expect.stringContaining("no service account token at /var/run/secrets"),
    );
  });

  test("sets the exit code to the result of a run that ends Succeeded, which is 0", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);
    const codes: number[] = [];

    await runEntryPoint(
      flags,
      {},
      (code) => codes.push(code),
      () => depsFor(request, time),
    );

    expect(codes).toEqual([0]);
    expect(calls.map((call) => call.method)).toEqual(["POST", "GET", "DELETE"]);
  });

  test("exits 1 and says the request client cannot reach the API server when the environment has no Kubernetes host", async () => {
    const codes: number[] = [];
    const printed = vi.spyOn(console, "error").mockImplementation(() => {});

    await runEntryPoint(flags, {}, (code) => codes.push(code));

    expect(codes).toEqual([1]);
    expect(printed).toHaveBeenCalledWith(
      expect.stringContaining("the request client cannot reach the API server"),
    );
  });
});

describe("isEntryPoint", () => {
  const script = "/work/my tools/backup-request-main.js";
  const moduleUrl = pathToFileURL(script).href;

  test("runs when the script path is the module's own path, even with a space in it", () => {
    expect(isEntryPoint(moduleUrl, script, (path) => path)).toBe(true);
  });

  test("runs when the script is reached through a symlink, by its real path", () => {
    expect(
      isEntryPoint(moduleUrl, "/link/backup-request-main.js", () => script),
    ).toBe(true);
  });

  test("runs when the script is named by a relative path", () => {
    expect(
      isEntryPoint(moduleUrl, "my tools/backup-request-main.js", (path) =>
        resolve("/work", path),
      ),
    ).toBe(true);
  });

  test("does not run when the script is another file", () => {
    expect(isEntryPoint(moduleUrl, "/work/other.js", (path) => path)).toBe(
      false,
    );
  });

  test("does not run when there is no script path", () => {
    expect(isEntryPoint(moduleUrl, undefined)).toBe(false);
  });
});
