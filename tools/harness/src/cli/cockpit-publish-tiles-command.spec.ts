import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const TILES_URL =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/tiles";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness cockpit publish --tiles-url checks the tiles route into the snapshot", () => {
  it("refuses a tiles check that names no environment, names the option, and makes no request", async () => {
    const fetch = vi.fn(async () => new Response('{"seq":1}', { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const found = fakeContext({
      options: { "tiles-url": TILES_URL, "dry-run": true },
    });
    found.deps.env = {};

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect(code).toBe(1);
    expect(found.err()).toContain("--environment is not set");
    expect(found.err()).toContain("such as --environment nonprod");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses to post the tiles check unless COCKPIT_PUBLISH is 1, and makes no request", async () => {
    const fetch = vi.fn(async () => new Response('{"seq":1}', { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const found = fakeContext({
      options: { "tiles-url": TILES_URL, environment: "nonprod" },
    });
    found.deps.env = {};

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect(code).toBe(1);
    expect(found.err()).toContain("The post step is off");
    expect(fetch).not.toHaveBeenCalled();
  });
});
