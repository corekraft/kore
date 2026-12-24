import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import { parseHarnessConfig } from "../flow/index.js";
import { markerAuthorsOn } from "../marker-author/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { markerTrustFor, markerTrustOf } from "./poll-helpers.js";

vi.mock("../flow/index.js", () => ({
  HARNESS_CONFIG: ".claude/harness.json",
  parseHarnessConfig: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({}));
vi.mock("../marker-author/index.js", () => ({ markerAuthorsOn: vi.fn() }));

type Parsed = ReturnType<typeof parseHarnessConfig>;
const parsed = (value: object): Parsed => value as unknown as Parsed;

function context(files: Record<string, string> = {}) {
  const exists = vi.fn((path: string) => Promise.resolve(path in files));
  const readFile = vi.fn((path: string) => Promise.resolve(files[path] ?? ""));
  return contextWith({
    root: () => Promise.resolve("/repo"),
    fs: { exists, readFile },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("markerTrustOf", () => {
  it("gives no trust and reads no config while the flag is off", async () => {
    const read = await markerTrustOf(context(), false);
    expect(read).toEqual({ value: undefined });
    expect(parseHarnessConfig).not.toHaveBeenCalled();
  });

  it("trusts the configured ownerLogin while the flag is on", async () => {
    vi.mocked(parseHarnessConfig).mockReturnValue(
      parsed({ ownerLogin: "junners" }),
    );
    const read = await markerTrustOf(
      context({ "/repo/.claude/harness.json": "{}" }),
      true,
    );
    expect(read).toEqual({ value: { owner: "junners" } });
  });

  it("refuses while the flag is on and .claude/harness.json is missing", async () => {
    const read = await markerTrustOf(context(), true);
    expect(read).toMatchObject({
      error: expect.stringContaining("harness.json"),
    });
  });

  it("refuses while the flag is on and the config names no ownerLogin", async () => {
    vi.mocked(parseHarnessConfig).mockReturnValue(parsed({}));
    const read = await markerTrustOf(
      context({ "/repo/.claude/harness.json": "{}" }),
      true,
    );
    expect(read).toMatchObject({
      error: expect.stringContaining("ownerLogin"),
    });
  });

  it("refuses with the config's own error when the config is malformed", async () => {
    vi.mocked(parseHarnessConfig).mockReturnValue(
      parsed({ error: "bad json" }),
    );
    const read = await markerTrustOf(
      context({ "/repo/.claude/harness.json": "{" }),
      true,
    );
    expect(read).toEqual({ error: "bad json" });
  });
});

describe("markerTrustFor", () => {
  it("gives no trust and reads no config while the local overlay's flag is off", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    const ctx = context({ "/repo/.claude/harness.json": "{}" });
    expect(await markerTrustFor(ctx)).toEqual({ value: undefined });
    expect(parseHarnessConfig).not.toHaveBeenCalled();
  });

  it("refuses with the overlay's own reason when the overlay cannot be read", async () => {
    vi.mocked(markerAuthorsOn).mockRejectedValue(
      new FlagError("Cannot read environments (EACCES); fix its permissions."),
    );
    expect(await markerTrustFor(context())).toEqual({
      error: "Cannot read environments (EACCES); fix its permissions.",
    });
  });

  it("refuses with the flag off when the overlay is broken, since the flag is read from it", async () => {
    vi.mocked(markerAuthorsOn).mockRejectedValue(
      new FlagError(
        "infra/environments/prod/environment.yaml has a features map that is not flag name to boolean.",
      ),
    );
    expect(await markerTrustFor(context())).toEqual({
      error:
        "infra/environments/prod/environment.yaml has a features map that is not flag name to boolean.",
    });
  });

  it("lets an unexpected error from the overlay read go up unchanged", async () => {
    vi.mocked(markerAuthorsOn).mockRejectedValue(new Error("EIO: read failed"));
    await expect(markerTrustFor(context())).rejects.toThrow("EIO: read failed");
  });

  it("refuses with the flag off when no repo root is found, with the root's own fix", async () => {
    const reason =
      "Cannot find the repo root: set CLAUDE_PROJECT_DIR to the repository root.";
    const ctx = contextWith({
      root: () => Promise.reject(new CommandError(reason)),
    });
    expect(await markerTrustFor(ctx)).toEqual({ error: reason });
    expect(markerAuthorsOn).not.toHaveBeenCalled();
  });

  it("lets an unexpected error from the repo root go up unchanged", async () => {
    const ctx = contextWith({
      root: () => Promise.reject(new Error("EIO: root")),
    });
    await expect(markerTrustFor(ctx)).rejects.toThrow("EIO: root");
  });

  it("trusts the configured ownerLogin when the local overlay's flag is on", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(parseHarnessConfig).mockReturnValue(
      parsed({ ownerLogin: "junners" }),
    );
    const ctx = context({ "/repo/.claude/harness.json": "{}" });
    expect(await markerTrustFor(ctx)).toEqual({ value: { owner: "junners" } });
    expect(markerAuthorsOn).toHaveBeenCalledWith(ctx.deps.fs, "/repo");
  });
});
