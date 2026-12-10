import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shadowCommand, type ShadowCommandDeps } from "./shadow-command.js";

vi.mock("./shadow-command.js", () => ({ shadowCommand: vi.fn() }));
vi.mock("../runtime/index.js", () => ({ ProcessRunner: class {} }));

async function runEntry(): Promise<ShadowCommandDeps> {
  vi.resetModules();
  await import("./shadow-entry.js");
  const { shadowCommand: command } = await import("./shadow-command.js");
  const latest = vi.mocked(command).mock.calls.at(-1);
  if (!latest) {
    throw new Error("The shadow entry did not call shadowCommand.");
  }
  return latest[1];
}

describe("shadow entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(shadowCommand).mockResolvedValue(0);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.exitCode = undefined;
  });

  it("passes the arguments after the program name to the shadow command", async () => {
    await runEntry();

    expect(shadowCommand).toHaveBeenCalledWith(
      process.argv.slice(2),
      expect.any(Object),
    );
  });

  it("reports no installed commit when none is defined", async () => {
    const deps = await runEntry();

    expect(deps.installed).toBeNull();
  });

  it("reports the defined commit as installed", async () => {
    vi.stubGlobal("__HOST_UPDATE_COMMIT__", "abc");

    const deps = await runEntry();

    expect(deps.installed).toBe("abc");
  });

  it("reports no installed commit when the defined commit is empty", async () => {
    vi.stubGlobal("__HOST_UPDATE_COMMIT__", "");

    const deps = await runEntry();

    expect(deps.installed).toBeNull();
  });

  it("writes to stdout and stderr through the dependencies it gives", async () => {
    const out = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const err = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);

    const deps = await runEntry();
    deps.write("line\n");
    deps.writeError("usage\n");

    expect(out).toHaveBeenCalledWith("line\n");
    expect(err).toHaveBeenCalledWith("usage\n");
    out.mockRestore();
    err.mockRestore();
  });

  it("sets the exit code to the result of the shadow command", async () => {
    vi.mocked(shadowCommand).mockResolvedValue(2);

    await runEntry();

    expect(process.exitCode).toBe(2);
  });
});
