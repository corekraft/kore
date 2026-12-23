import { describe, expect, it } from "vitest";
import { cockpitCommands } from "./cockpit-commands.js";
import { fakeContext } from "./command-support.js";

describe("harness cockpit watch", () => {
  it("names the option to pass when HOME is not set", async () => {
    const found = fakeContext({ options: {} });
    found.deps.env = {};

    expect(await cockpitCommands["watch"]!.run(found.context)).toBe(1);
    expect(found.err()).toContain("Pass --lanes-dir with the folder");
  });

  it("prints its process id, then stops for a hold file in the named folder", async () => {
    const found = fakeContext({ options: { "lanes-dir": "/named" } });
    found.deps.fs.exists = async (path) => path === "/named/cockpit-post.hold";

    expect(await cockpitCommands["watch"]!.run(found.context)).toBe(0);
    expect(found.out()).toContain(`process ${process.pid}`);
    expect(found.out()).toContain("/named/cockpit-post.hold");
  });
});
