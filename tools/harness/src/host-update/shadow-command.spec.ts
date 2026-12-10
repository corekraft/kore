import { beforeEach, describe, expect, it, vi } from "vitest";
import { runShadow } from "./shadow.js";
import { publicPathGetter } from "./public-path-getter.js";
import { shadowCommand, type ShadowCommandDeps } from "./shadow-command.js";
import type { Runner } from "../runtime/index.js";

vi.mock("./shadow.js", () => ({ runShadow: vi.fn() }));
vi.mock("./public-path-getter.js", () => ({ publicPathGetter: vi.fn() }));

const INSTALLED = "c".repeat(40);
const NOW = new Date("2026-12-10T10:00:00.000Z");
const RUNNER = {} as Runner;
const FETCHER = vi.fn() as unknown as typeof fetch;
const GETTER = vi.fn();
const USAGE = "Usage: host-update [--help]\n";

function deps(overrides: Partial<ShadowCommandDeps> = {}): ShadowCommandDeps {
  return {
    runner: RUNNER,
    fetcher: FETCHER,
    now: () => NOW,
    installed: INSTALLED,
    write: vi.fn(),
    writeError: vi.fn(),
    ...overrides,
  };
}

describe("shadowCommand", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(publicPathGetter).mockReturnValue(GETTER);
  });

  it("runs the shadow with no argument and writes the line it returns", async () => {
    vi.mocked(runShadow).mockResolvedValue('{"verdict":"current"}');
    const d = deps();

    const code = await shadowCommand([], d);

    expect(publicPathGetter).toHaveBeenCalledWith(FETCHER);
    expect(runShadow).toHaveBeenCalledWith({
      runner: RUNNER,
      get: GETTER,
      now: d.now,
      installed: INSTALLED,
      paths: {
        applied: "/etc/kore-host-update/applied",
        record: "/var/lib/kore-host-update/record.jsonl",
        clone: "/var/lib/kore-host-update/kore.git",
      },
    });
    expect(d.write).toHaveBeenCalledWith('{"verdict":"current"}\n');
    expect(code).toBe(0);
  });

  it("returns zero when the shadow line has the verdict error", async () => {
    vi.mocked(runShadow).mockResolvedValue('{"verdict":"error"}');
    const d = deps();

    const code = await shadowCommand([], d);

    expect(d.write).toHaveBeenCalledWith('{"verdict":"error"}\n');
    expect(code).toBe(0);
  });

  it("writes the usage and returns zero for --help without running the shadow", async () => {
    const d = deps();

    const code = await shadowCommand(["--help"], d);

    expect(d.write).toHaveBeenCalledWith(USAGE);
    expect(runShadow).not.toHaveBeenCalled();
    expect(code).toBe(0);
  });

  it("names the unknown argument, then the usage, on stderr and returns two", async () => {
    const d = deps();

    const code = await shadowCommand(["--bogus"], d);

    expect(d.writeError).toHaveBeenCalledWith(
      `Unknown arguments: --bogus.\n${USAGE}`,
    );
    expect(d.write).not.toHaveBeenCalled();
    expect(runShadow).not.toHaveBeenCalled();
    expect(code).toBe(2);
  });

  it("names the extra argument, then the usage, on stderr and returns two when --help has a second argument", async () => {
    const d = deps();

    const code = await shadowCommand(["--help", "extra"], d);

    expect(d.writeError).toHaveBeenCalledWith(
      `Unknown arguments: --help extra.\n${USAGE}`,
    );
    expect(d.write).not.toHaveBeenCalled();
    expect(runShadow).not.toHaveBeenCalled();
    expect(code).toBe(2);
  });

  it("lets a failed shadow run reject without catching the error", async () => {
    vi.mocked(runShadow).mockRejectedValue(new Error("clone is gone"));

    await expect(shadowCommand([], deps())).rejects.toThrow("clone is gone");
  });
});
