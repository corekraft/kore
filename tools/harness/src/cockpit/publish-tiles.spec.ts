import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import type { Fetch } from "./ingest.js";
import { publishInputOf, publishOf } from "./publish.js";
import { checkSnapshot } from "./snapshot-check.js";
import type { UptimeField } from "./uptime-publish.js";
import type { UptimeCheck } from "./uptime-tiles.js";

const NOW = "2026-12-17T10:00:30.000Z";
const INGEST_URL =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots";
const OIDC_ENV = {
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://runner.example/oidc?x=1",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
  COCKPIT_TARGET: "nonprod",
};
const PLAN =
  "## Purpose\n\nShow the cockpit.\n\n### Step 0: Add the probe\n\n- [ ] [Open](https://github.com/corekraft/kore/issues/5002)\n";
const UP: UptimeField = {
  state: "up",
  lastRecord: "2026-12-17T10:00:00Z",
  strip: [],
  worstDay: null,
  deploys: null,
  asOf: NOW,
};
const DOWN: UptimeField = { ...UP, state: "down" };

function undercurrentFileSystem(): FileSystem {
  return {
    readdir: async () => ["undercurrent.yaml"],
    readFile: async (path: string) =>
      path.endsWith("service-plans.txt")
        ? "undercurrent undercurrent.md\n"
        : PLAN,
  } as unknown as FileSystem;
}

function ingestFetch() {
  return vi.fn<Fetch>(async (url: string | URL, init?: RequestInit) => {
    if (String(url).startsWith("https://runner.example/oidc")) {
      return new Response('{"value":"oidc-token"}', { status: 200 });
    }
    const problems = checkSnapshot(textOf(init?.body));
    return new Response("", { status: problems.length === 0 ? 202 : 422 });
  });
}

function postWith(fetch: ReturnType<typeof ingestFetch>, uptime: UptimeCheck) {
  return publishInputOf({
    fs: undercurrentFileSystem(),
    root: "/repo",
    observedAt: NOW,
    env: OIDC_ENV,
    fetch,
    uptime,
  });
}

function postedBodyOf(fetch: ReturnType<typeof ingestFetch>): string {
  const posts = fetch.mock.calls.filter(([url]) => String(url) === INGEST_URL);
  expect(posts).toHaveLength(1);
  return textOf(posts[0]?.[1]?.body);
}

function textOf(body: unknown): string {
  return typeof body === "string" ? body : "";
}

function undercurrentUptimeOf(body: string): unknown {
  const parsed = JSON.parse(body) as {
    services: { name: string; uptime: unknown }[];
  };
  return parsed.services.find((service) => service.name === "undercurrent")
    ?.uptime;
}

describe("publishOf posts one snapshot with the tiles field, and the app's contract accepts it", () => {
  it("posts an up field under the environment, and the body passes the snapshot contract", async () => {
    const fetch = ingestFetch();
    const check: UptimeCheck = {
      environment: "nonprod",
      field: UP,
      problem: null,
    };

    const outcome = await postWith(fetch, check);

    expect(outcome).toMatchObject({ ok: true, stdout: expect.any(String) });
    const body = postedBodyOf(fetch);
    expect(checkSnapshot(body)).toEqual([]);
    expect(undercurrentUptimeOf(body)).toEqual({ nonprod: UP });
  });

  it("posts a down field the same way, and the body passes the snapshot contract", async () => {
    const fetch = ingestFetch();
    const check: UptimeCheck = {
      environment: "nonprod",
      field: DOWN,
      problem: "The tiles check failed 3 tries. The last try: status 503.",
    };

    await postWith(fetch, check);

    const body = postedBodyOf(fetch);
    expect(checkSnapshot(body)).toEqual([]);
    expect(undercurrentUptimeOf(body)).toEqual({ nonprod: DOWN });
  });

  it("prints the problem of the last try to stderr, and still posts the down field", async () => {
    const problem = "The tiles check failed 3 tries. The last try: status 503.";
    const fetch = ingestFetch();

    const outcome = await postWith(fetch, {
      environment: "nonprod",
      field: DOWN,
      problem,
    });

    expect(outcome).toMatchObject({
      ok: true,
      stderr: expect.arrayContaining([`${problem}\n`]),
    });
    expect(postedBodyOf(fetch)).toContain('"state":"down"');
  });

  it("posts no uptime field when no tiles check is given", async () => {
    const fetch = ingestFetch();

    await publishOf(undercurrentFileSystem(), "/repo", NOW, OIDC_ENV, fetch);

    expect(undercurrentUptimeOf(postedBodyOf(fetch))).toEqual({});
  });
});
