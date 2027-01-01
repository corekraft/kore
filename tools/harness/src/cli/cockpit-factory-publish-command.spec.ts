import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryPublishOf } from "../cockpit/index.js";
import { cockpitCommands } from "./cockpit-commands.js";
import { fakeContext } from "./command-support.js";

vi.mock("node:os", async (original) => ({
  ...(await original<typeof import("node:os")>()),
  hostname: () => "invented-host",
}));
vi.mock("../cockpit/index.js", () => ({
  dryRunOf: vi.fn(),
  dryRunUptimeOf: vi.fn(),
  factoryPublishOf: vi.fn(),
  lanePublishOf: vi.fn(),
  mandatesRunOf: vi.fn(),
  postUptimeOf: vi.fn(),
  publishInputOf: vi.fn(),
  tilesCheckOf: vi.fn(),
}));
vi.mock("../session/index.js", () => ({
  SessionRegistry: {},
  terminalsFor: () => "the terminals",
}));

const command = cockpitCommands["factory-publish"]!;

function running(options: Record<string, string | boolean>) {
  const found = fakeContext({ options });
  found.deps.env = { KORE_ROOT: "/repo" };
  return { ...found, run: () => command.run(found.context) };
}

beforeEach(() => {
  vi.mocked(factoryPublishOf).mockReset();
});

describe("harness cockpit factory-publish", () => {
  it("prints the record of this host and checkout with --dry-run", async () => {
    vi.mocked(factoryPublishOf).mockResolvedValue({
      ok: true,
      stdout: "the record\n",
    });
    const found = running({ "dry-run": true });

    expect([await found.run(), found.out(), found.err()]).toEqual([
      0,
      "the record\n",
      "",
    ]);
    expect(factoryPublishOf).toHaveBeenCalledWith(
      expect.objectContaining({
        localHost: "invented-host",
        root: await found.deps.root(),
        terminals: "the terminals",
        runner: found.deps.runner,
        dryRun: true,
      }),
    );
  });

  it("exits 1 with the reason when the record is refused", async () => {
    vi.mocked(factoryPublishOf).mockResolvedValue({
      ok: false,
      stderr: ["not clean\n"],
    });
    const found = running({ "dry-run": true });

    expect([await found.run(), found.out(), found.err()]).toEqual([
      1,
      "",
      "not clean\n",
    ]);
  });

  it("asks for a post without --dry-run, with the environment of the host locks", async () => {
    vi.mocked(factoryPublishOf).mockResolvedValue({
      ok: true,
      stdout: "sent\n",
    });
    const found = running({});

    expect([await found.run(), found.out()]).toEqual([0, "sent\n"]);
    expect(factoryPublishOf).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: false, env: found.deps.env }),
    );
  });

  it("says in its help that a post needs the flag, and that the gap holds across hosts", () => {
    expect(command.help.effects.detail).toContain(
      "needs the flag `undercurrent.cockpit-factory` set to true on main and in this checkout",
    );
    expect(command.help.effects.detail).toContain(
      "the 4 minute gap holds across hosts",
    );
  });
});

describe("the --accept-run option of factory-publish", () => {
  it("passes --accept-run to the post as a list of run ids", async () => {
    vi.mocked(factoryPublishOf).mockResolvedValue({
      ok: true,
      stdout: "sent\n",
    });
    const found = running({ "accept-run": "9" });

    expect(await found.run()).toBe(0);
    expect(factoryPublishOf).toHaveBeenCalledWith(
      expect.objectContaining({ acceptRun: [9] }),
    );
  });

  it("passes a comma-separated --accept-run to the post as a list of run ids", async () => {
    vi.mocked(factoryPublishOf).mockResolvedValue({
      ok: true,
      stdout: "sent\n",
    });
    const found = running({ "accept-run": "9,10" });

    expect(await found.run()).toBe(0);
    expect(factoryPublishOf).toHaveBeenCalledWith(
      expect.objectContaining({ acceptRun: [9, 10] }),
    );
  });

  it("names the comma-separated form of --accept-run in its help", () => {
    expect(command.help.flags["accept-run"]).toContain("--accept-run");
    expect(command.help.flags["accept-run"]).toContain("comma-separated");
    expect(command.help.flags["accept-run"]).toContain("9,10");
  });
});
