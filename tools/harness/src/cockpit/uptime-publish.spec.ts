import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { dryRunUptimeOf, postUptimeOf } from "./uptime-publish.js";

const LOG_DIR = "/var/lib/undercurrent/nonprod";
const OBSERVED_AT = "2026-12-17T10:00:30.000Z";
const DAY = "2026-12-17";
const NONPROD_INGEST =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots";
const OLD_INGEST = "https://ingest.example.test/cockpit/snapshot";
const INGEST = {
  COCKPIT_TARGET: "nonprod",
  COCKPIT_INGEST_TOKEN: "ingest-token",
};

function recordOf(minute: string, failed = false): string {
  const ok = { ok: true, status: 200 };
  const bad = { ok: false, status: null, error: "timeout" };
  return JSON.stringify({
    minute,
    results: {
      page: failed ? bad : ok,
      tileWrite: ok,
      tileRead: ok,
      stream: ok,
    },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
}

const GOOD_DAY = { [DAY]: [recordOf("2026-12-17T10:00Z")] };

function fileSystemWith(
  days: Record<string, string[]> | "missing",
): FileSystem {
  const missing = () =>
    Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
  return {
    readdir: vi.fn(async (path: string) => {
      if (days === "missing") {
        return missing();
      }
      return path === LOG_DIR ? Object.keys(days) : [];
    }),
    readFile: vi.fn(async (path: string) => {
      const name = path.slice(LOG_DIR.length + 1);
      if (days === "missing" || !(name in days)) {
        return missing();
      }
      return `${days[name]!.join("\n")}\n`;
    }),
  } as unknown as FileSystem;
}

function stdoutOf(outcome: { ok: boolean; stdout?: string }): string {
  return outcome.ok ? (outcome.stdout ?? "") : "";
}

function stderrOf(outcome: { ok: boolean; stderr?: string[] }): string {
  return outcome.ok ? "" : (outcome.stderr ?? []).join("");
}

describe("dryRunUptimeOf prints a valid uptime field for the log folder", () => {
  it("names the log folder as the environment and classifies its newest record as up", async () => {
    const outcome = await dryRunUptimeOf(
      fileSystemWith({
        [DAY]: [recordOf("2026-12-17T09:58Z"), recordOf("2026-12-17T10:00Z")],
      }),
      LOG_DIR,
      OBSERVED_AT,
    );

    expect(JSON.parse(stdoutOf(outcome))).toEqual({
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
    const outcome = await dryRunUptimeOf(
      fileSystemWith({ [DAY]: [recordOf("2026-12-17T10:00Z", true)] }),
      LOG_DIR,
      OBSERVED_AT,
    );

    expect(JSON.parse(stdoutOf(outcome)).nonprod).toMatchObject({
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

    expect(JSON.parse(stdoutOf(outcome)).nonprod).toMatchObject({
      state: "not-measured",
      lastRecord: null,
    });
  });

  it("refuses a log folder whose name is not an environment name, and names the folder to rename", async () => {
    const outcome = await dryRunUptimeOf(
      fileSystemWith(GOOD_DAY),
      "/var/lib/undercurrent/Non Prod",
      OBSERVED_AT,
    );

    expect(stderrOf(outcome)).toContain("Non Prod");
    expect(stderrOf(outcome)).toContain("lowercase letters");
  });
});

function fetchReturning(status: number | Error) {
  return vi.fn(async (_url: string | URL, _init?: RequestInit) => {
    if (status instanceof Error) {
      throw status;
    }
    return new Response("", { status });
  });
}

describe("postUptimeOf posts the uptime field with the ingest credential", () => {
  it("posts the field of the service undercurrent to the ingest URL and reports the status", async () => {
    const fetch = fetchReturning(202);

    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      INGEST,
      fetch,
    );

    expect(outcome).toEqual({
      ok: true,
      stdout: expect.stringContaining("status 202"),
    });
    const [url, init] = fetch.mock.calls[0]!;
    const body = init?.body;
    expect(url).toBe(NONPROD_INGEST);
    expect(init?.headers).toMatchObject({
      authorization: "Bearer ingest-token",
    });
    expect(typeof body === "string" ? JSON.parse(body) : null).toMatchObject({
      service: "undercurrent",
      uptime: { nonprod: { state: "up", strip: [], worstDay: null } },
    });
  });
});

describe("postUptimeOf posts to COCKPIT_INGEST_URL when only that variable is set", () => {
  it("posts the field to the address of COCKPIT_INGEST_URL and reports the status", async () => {
    const fetch = fetchReturning(202);

    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      {
        COCKPIT_INGEST_URL: OLD_INGEST,
        COCKPIT_INGEST_TOKEN: INGEST.COCKPIT_INGEST_TOKEN,
      },
      fetch,
    );

    expect(outcome).toEqual({
      ok: true,
      stdout: expect.stringContaining("status 202"),
    });
    expect(fetch.mock.calls[0]![0]).toBe(OLD_INGEST);
  });
});

describe("postUptimeOf refuses to post without its settings, and reports a failed post", () => {
  it("refuses to post when COCKPIT_INGEST_TOKEN is not set, names it, and makes no request", async () => {
    const fetch = fetchReturning(202);

    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      { COCKPIT_TARGET: INGEST.COCKPIT_TARGET },
      fetch,
    );

    expect(stderrOf(outcome)).toContain("COCKPIT_INGEST_TOKEN is not set");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses to post when neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set, names the target to set, and makes no request", async () => {
    const fetch = fetchReturning(202);

    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      { COCKPIT_INGEST_TOKEN: INGEST.COCKPIT_INGEST_TOKEN },
      fetch,
    );

    expect(stderrOf(outcome)).toContain(
      "Set COCKPIT_TARGET to nonprod or prod",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses to post when COCKPIT_TARGET is not a target, names it, and makes no request", async () => {
    const fetch = fetchReturning(202);

    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      {
        COCKPIT_TARGET: "staging",
        COCKPIT_INGEST_TOKEN: INGEST.COCKPIT_INGEST_TOKEN,
      },
      fetch,
    );

    expect(stderrOf(outcome)).toContain('COCKPIT_TARGET is "staging"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a refused post as a failure with its status, and posts nothing as recorded", async () => {
    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      INGEST,
      fetchReturning(500),
    );

    expect(outcome).toEqual({
      ok: false,
      stderr: [expect.stringContaining("status 500")],
    });
  });

  it("reports a network failure as a failure, and posts nothing as recorded", async () => {
    const outcome = await postUptimeOf(
      fileSystemWith(GOOD_DAY),
      LOG_DIR,
      OBSERVED_AT,
      INGEST,
      fetchReturning(new Error("connect ECONNREFUSED")),
    );

    expect(stderrOf(outcome)).toContain("ECONNREFUSED");
  });
});
