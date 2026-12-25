import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext, NOW } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const LOG_DIR = "/var/lib/undercurrent/nonprod";

function folderWithOneGoodRecord(): FileSystem {
  const outcome = { ok: true, status: 200 };
  const record = JSON.stringify({
    minute: "2026-01-02T03:04Z",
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
  return {
    readdir: vi.fn(async () => ["2026-01-02"]),
    readFile: vi.fn(async () => `${record}\n`),
  } as unknown as FileSystem;
}

describe("harness cockpit uptime --dry-run prints the uptime field of the log folder", () => {
  it("prints the field of the folder named by COCKPIT_LOG_DIR, and exits 0", async () => {
    const found = fakeContext({ options: { "dry-run": true } });
    found.deps.fs = folderWithOneGoodRecord();
    found.deps.env = { COCKPIT_LOG_DIR: LOG_DIR };

    const code = await cockpitCommands["uptime"]!.run(found.context);

    expect(code).toBe(0);
    expect(JSON.parse(found.out())).toEqual({
      nonprod: {
        state: "up",
        lastRecord: "2026-01-02T03:04:00Z",
        strip: [],
        worstDay: null,
        deploys: null,
        asOf: NOW,
      },
    });
  });

  it("refuses to run without COCKPIT_LOG_DIR, names the variable, and exits 1", async () => {
    const found = fakeContext({ options: { "dry-run": true } });
    found.deps.fs = folderWithOneGoodRecord();
    found.deps.env = {};

    const code = await cockpitCommands["uptime"]!.run(found.context);

    expect(code).toBe(1);
    expect(found.err()).toContain("COCKPIT_LOG_DIR is not set");
    expect(found.out()).toBe("");
  });
});

const INGEST_ENV = {
  COCKPIT_LOG_DIR: LOG_DIR,
  COCKPIT_TARGET: "nonprod",
  COCKPIT_INGEST_TOKEN: "ingest-token",
};

describe("harness cockpit uptime posts the uptime field only when COCKPIT_PUBLISH is 1", () => {
  it("refuses to post unless COCKPIT_PUBLISH is 1, names the switch, and makes no request", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    const found = fakeContext({ options: {} });
    found.deps.fs = folderWithOneGoodRecord();
    found.deps.env = INGEST_ENV;

    const code = await cockpitCommands["uptime"]!.run(found.context);

    expect(code).toBe(1);
    expect(found.err()).toContain("COCKPIT_PUBLISH=1");
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("posts the uptime field of the log folder when COCKPIT_PUBLISH is 1, and exits 0", async () => {
    const fetch = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response("", { status: 202 }),
    );
    vi.stubGlobal("fetch", fetch);
    const found = fakeContext({ options: {} });
    found.deps.fs = folderWithOneGoodRecord();
    found.deps.env = { ...INGEST_ENV, COCKPIT_PUBLISH: "1" };

    const code = await cockpitCommands["uptime"]!.run(found.context);

    expect(code).toBe(0);
    expect(found.out()).toContain("status 202");
    const [url, init] = fetch.mock.calls[0]!;
    const body = init?.body;
    expect(url).toBe(
      "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots",
    );
    expect(typeof body === "string" ? JSON.parse(body) : null).toMatchObject({
      service: "undercurrent",
      uptime: { nonprod: { state: "up" } },
    });
    vi.unstubAllGlobals();
  });
});
