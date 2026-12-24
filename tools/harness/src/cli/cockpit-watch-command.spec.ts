import { describe, expect, it, vi } from "vitest";
import type * as Cockpit from "../cockpit/index.js";
import { factoryPublishOf, lanePublishOf, watchOf } from "../cockpit/index.js";
import type { Runner } from "../runtime/index.js";
import { cockpitCommands } from "./cockpit-commands.js";
import { fakeContext } from "./command-support.js";

vi.mock("../cockpit/index.js", async (importOriginal) => {
  const real = await importOriginal<typeof Cockpit>();
  return {
    ...real,
    factoryPublishOf: vi.fn(real.factoryPublishOf),
    lanePublishOf: vi.fn(real.lanePublishOf),
    watchOf: vi.fn(real.watchOf),
  };
});

const OUTPUT: Record<string, string> = {
  git: "/repo/.git\n",
  hc: "hc 0.1.23\n",
};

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

describe("the commands that harness cockpit watch runs", () => {
  it("each have 60 seconds, those of a post included", async () => {
    const found = fakeContext({ options: { "lanes-dir": "/named" } });
    const run = vi.fn<Runner["run"]>(async (command) => ({
      code: 0,
      stdout: OUTPUT[command] ?? "",
      stderr: "",
    }));
    found.deps.runner = { run };
    vi.mocked(factoryPublishOf).mockImplementationOnce(async (input) => {
      await input.terminals.list();
      await input.runner.run("node", ["check"]);
      return { ok: true, stdout: "" };
    });
    vi.mocked(lanePublishOf).mockImplementationOnce(async (input) => {
      await input.terminals.list();
      await input.sessionOf("writer-one");
      await input.runner.run("gh", ["api"]);
      return { ok: true, stdout: "" };
    });
    vi.mocked(watchOf).mockImplementationOnce(async (input) => {
      await input.runner.run("gh", ["run", "list"]);
      await input.publish.factory();
      await input.publish.lane(1);
      return 0;
    });

    expect(await cockpitCommands["watch"]!.run(found.context)).toBe(0);
    const calls = run.mock.calls;
    expect(new Set(calls.map(([command]) => command))).toEqual(
      new Set(["gh", "hc", "git", "node"]),
    );
    expect(new Set(calls.map(([, , options]) => options?.timeoutMs))).toEqual(
      new Set([60_000]),
    );
  });
});
