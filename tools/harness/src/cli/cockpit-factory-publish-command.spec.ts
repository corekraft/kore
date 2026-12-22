import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryDryRunOf } from "../cockpit/index.js";
import { cockpitCommands } from "./cockpit-commands.js";
import { fakeContext } from "./command-support.js";

vi.mock("node:os", async (original) => ({
  ...(await original<typeof import("node:os")>()),
  hostname: () => "invented-host",
}));
vi.mock("../cockpit/index.js", async (original) => ({
  ...(await original<typeof import("../cockpit/index.js")>()),
  factoryDryRunOf: vi.fn(),
}));
vi.mock("../session/index.js", async (original) => ({
  ...(await original<typeof import("../session/index.js")>()),
  terminalsFor: () => "the terminals",
}));

const command = cockpitCommands["factory-publish"]!;

function running(options: Record<string, boolean>) {
  const found = fakeContext({ options });
  found.deps.env = { KORE_ROOT: "/repo" };
  return { ...found, run: () => command.run(found.context) };
}

beforeEach(() => {
  vi.mocked(factoryDryRunOf).mockReset();
});

describe("harness cockpit factory-publish", () => {
  it("prints the record of this host and checkout with --dry-run", async () => {
    vi.mocked(factoryDryRunOf).mockResolvedValue({
      ok: true,
      stdout: "the record\n",
    });
    const found = running({ "dry-run": true });

    expect([await found.run(), found.out(), found.err()]).toEqual([
      0,
      "the record\n",
      "",
    ]);
    expect(factoryDryRunOf).toHaveBeenCalledWith(
      expect.objectContaining({
        localHost: "invented-host",
        root: await found.deps.root(),
        terminals: "the terminals",
        runner: found.deps.runner,
      }),
    );
  });

  it("exits 1 with the reason when the record is refused", async () => {
    vi.mocked(factoryDryRunOf).mockResolvedValue({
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

  it("reads nothing without --dry-run, and says how to print the record", async () => {
    const found = running({});

    expect([await found.run(), found.err()]).toEqual([
      1,
      "harness cockpit factory-publish cannot post yet, so nothing is read or posted. Run `harness cockpit factory-publish --dry-run` to print the record.\n",
    ]);
    expect(factoryDryRunOf).not.toHaveBeenCalled();
  });
});
