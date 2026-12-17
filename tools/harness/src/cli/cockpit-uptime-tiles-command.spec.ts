import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext, NOW } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const TILES_URL =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/tiles";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness cockpit uptime --tiles-url checks the tiles route from outside", () => {
  it("refuses a tiles check that names no environment, names the option, and makes no request", async () => {
    const fetch = vi.fn(async () => new Response('{"seq":1}', { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const found = fakeContext({ options: { "tiles-url": TILES_URL } });
    found.deps.env = {};

    const code = await cockpitCommands["uptime"]!.run(found.context);

    expect(code).toBe(1);
    expect(found.err()).toContain("--environment");
    expect(found.err()).toContain("such as --environment nonprod");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("prints the field of a good tiles check with no log folder set, and exits 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"seq":11}', { status: 200 })),
    );
    const found = fakeContext({
      options: {
        "tiles-url": TILES_URL,
        environment: "nonprod",
        "dry-run": true,
      },
    });
    found.deps.env = {};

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

  it("refuses to post the tiles check unless COCKPIT_PUBLISH is 1, and makes no request", async () => {
    const fetch = vi.fn(
      async () => new Response('{"seq":11}', { status: 200 }),
    );
    vi.stubGlobal("fetch", fetch);
    const found = fakeContext({
      options: { "tiles-url": TILES_URL, environment: "nonprod" },
    });
    found.deps.env = {};

    const code = await cockpitCommands["uptime"]!.run(found.context);

    expect(code).toBe(1);
    expect(found.err()).toContain("The post step is off");
    expect(fetch).not.toHaveBeenCalled();
  });
});
