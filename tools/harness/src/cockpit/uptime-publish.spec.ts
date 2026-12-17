import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { dryRunUptimeOf, postUptimeOf } from "./uptime-publish.js";

const LOG_DIR = "/var/lib/undercurrent/nonprod";
const OBSERVED_AT = "2026-12-17T10:00:30.000Z";
const DAY = "2026-12-17";

function okRecord(minute: string): string {
  const outcome = { ok: true, status: 200 };
  return JSON.stringify({
    minute,
    results: {
      page: outcome,
      tileWrite: outcome,
      tileRead: outcome,
      stream: outcome,
    },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
}

function failedRecord(minute: string): string {
  const failed = { ok: false, status: null, error: "timeout" };
  return JSON.stringify({
    minute,
    results: { page: failed, tileWrite: null, tileRead: null, stream: null },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
}

function missingFolder(): Error {
  return Object.assign(new Error(`ENOENT: ${LOG_DIR}`), { code: "ENOENT" });
}

function fileSystemWith(
  days: Record<string, string[]> | "missing",
): FileSystem {
  const fake = {
    readdir: vi.fn(async (path: string) => {
      if (days === "missing") {
        throw missingFolder();
      }
      return path === LOG_DIR ? Object.keys(days) : [];
    }),
    readFile: vi.fn(async (path: string) => {
      const name = path.slice(LOG_DIR.length + 1);
      if (days === "missing" || !(name in days)) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      }
      return `${days[name]!.join("\n")}\n`;
    }),
  };
  return fake as unknown as FileSystem;
}

function fieldOf(stdout: string): Record<string, unknown> {
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe("dryRunUptimeOf prints a valid uptime field for the log folder", () => {
  it("names the log folder as the environment and classifies its newest record as up", async () => {
    const fs = fileSystemWith({
      [`${DAY}`]: [
        okRecord("2026-12-17T09:58Z"),
        okRecord("2026-12-17T10:00Z"),
      ],
    });

    const outcome = await dryRunUptimeOf(fs, LOG_DIR, OBSERVED_AT);

    expect(outcome).toEqual({
      ok: true,
      stdout: expect.stringContaining('"nonprod"'),
    });
    expect(fieldOf(outcome.ok ? outcome.stdout : "")).toEqual({
      nonprod: {
        state: "up",
        lastRecord: "2026-12-17T10:00:00Z",
        strip: [],
        worstDay: null,
        deploys: null,
        asOf: OBSERVED_AT,
      },
    });
  });

  it("prints a down state when the newest record has a failed call", async () => {
    const fs = fileSystemWith({
      [`${DAY}`]: [
        okRecord("2026-12-17T09:59Z"),
        failedRecord("2026-12-17T10:00Z"),
      ],
    });

    const outcome = await dryRunUptimeOf(fs, LOG_DIR, OBSERVED_AT);

    expect(fieldOf(outcome.ok ? outcome.stdout : "").nonprod).toMatchObject({
      state: "down",
      lastRecord: "2026-12-17T10:00:00Z",
    });
  });

  it("prints not-measured when the log folder does not exist", async () => {
    const outcome = await dryRunUptimeOf(
      fileSystemWith("missing"),
      LOG_DIR,
      OBSERVED_AT,
    );

    expect(fieldOf(outcome.ok ? outcome.stdout : "").nonprod).toMatchObject({
      state: "not-measured",
      lastRecord: null,
    });
  });

  it("refuses a log folder whose name is not an environment name, and names the folder to rename", async () => {
    const outcome = await dryRunUptimeOf(
      fileSystemWith({ [DAY]: [okRecord("2026-12-17T10:00Z")] }),
      "/var/lib/undercurrent/Non Prod",
      OBSERVED_AT,
    );

    expect(outcome).toEqual({
      ok: false,
      stderr: [expect.stringContaining("Non Prod")],
    });
    expect(outcome.ok ? "" : outcome.stderr[0]).toContain("lowercase letters");
  });
});

interface FakeResponse {
  status: number;
}

function fetchReturning(response: FakeResponse | Error) {
  return vi.fn(async (_url: string | URL, _init?: RequestInit) => {
    if (response instanceof Error) {
      throw response;
    }
    return new Response("", { status: response.status });
  });
}

const INGEST = {
  COCKPIT_INGEST_URL: "https://undercurrent.example/ingest",
  COCKPIT_INGEST_TOKEN: "ingest-token",
};

describe("postUptimeOf posts the uptime field with the ingest credential", () => {
  it("posts the field of the service undercurrent to the ingest URL and reports the status", async () => {
    const fetch = fetchReturning({ status: 202 });
    const fs = fileSystemWith({ [DAY]: [okRecord("2026-12-17T10:00Z")] });

    const outcome = await postUptimeOf(fs, LOG_DIR, OBSERVED_AT, INGEST, fetch);

    expect(outcome).toEqual({
      ok: true,
      stdout: expect.stringContaining("status 202"),
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(INGEST.COCKPIT_INGEST_URL);
    expect(init?.headers).toMatchObject({
      authorization: "Bearer ingest-token",
    });
    const body = init?.body;
    expect(typeof body === "string" ? JSON.parse(body) : null).toMatchObject({
      service: "undercurrent",
      uptime: {
        nonprod: { state: "up", strip: [], worstDay: null, deploys: null },
      },
    });
  });
});

describe("postUptimeOf refuses to post without its settings, and reports a failed post", () => {
  it("refuses to post when COCKPIT_INGEST_TOKEN is not set, names it, and makes no request", async () => {
    const fetch = fetchReturning({ status: 202 });
    const fs = fileSystemWith({ [DAY]: [okRecord("2026-12-17T10:00Z")] });

    const outcome = await postUptimeOf(
      fs,
      LOG_DIR,
      OBSERVED_AT,
      { COCKPIT_INGEST_URL: INGEST.COCKPIT_INGEST_URL },
      fetch,
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(
      "COCKPIT_INGEST_TOKEN is not set",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses to post when COCKPIT_INGEST_URL is not set, names it, and makes no request", async () => {
    const fetch = fetchReturning({ status: 202 });
    const fs = fileSystemWith({ [DAY]: [okRecord("2026-12-17T10:00Z")] });

    const outcome = await postUptimeOf(
      fs,
      LOG_DIR,
      OBSERVED_AT,
      { COCKPIT_INGEST_TOKEN: INGEST.COCKPIT_INGEST_TOKEN },
      fetch,
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(
      "COCKPIT_INGEST_URL is not set",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a refused post as a failure with its status and prints nothing as posted", async () => {
    const fetch = fetchReturning({ status: 500 });
    const fs = fileSystemWith({ [DAY]: [okRecord("2026-12-17T10:00Z")] });

    const outcome = await postUptimeOf(fs, LOG_DIR, OBSERVED_AT, INGEST, fetch);

    expect(outcome).toEqual({
      ok: false,
      stderr: [expect.stringContaining("status 500")],
    });
  });

  it("reports a network failure as a failure and prints nothing as posted", async () => {
    const fetch = fetchReturning(new Error("connect ECONNREFUSED"));
    const fs = fileSystemWith({ [DAY]: [okRecord("2026-12-17T10:00Z")] });

    const outcome = await postUptimeOf(fs, LOG_DIR, OBSERVED_AT, INGEST, fetch);

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain("ECONNREFUSED");
  });
});
