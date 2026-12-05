import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import { contextWith } from "./command-support.js";
import { readOwnerStop } from "./decision-default-reads.js";
import { ownerStopOf } from "./owner-stop-gate.js";

vi.mock("../decision/index.js", () => ({}));
vi.mock("../flag/index.js", () => ({
  FlagError: class extends Error {},
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
}));
vi.mock("../plan/index.js", () => ({}));
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));

const read = () =>
  readOwnerStop(contextWith({}), "corekraft/kore", "owner-login");

beforeEach(() => {
  vi.resetAllMocks();
});

describe("decision default's read of the owner's stop", () => {
  it("returns what the gate says", async () => {
    vi.mocked(ownerStopOf).mockResolvedValue({ stopped: false });

    expect(await read()).toEqual({ stopped: false });
  });

  it("turns a malformed overlay into its message", async () => {
    vi.mocked(ownerStopOf).mockRejectedValue(new FlagError("bad overlay"));

    expect(await read()).toEqual({ error: "bad overlay" });
  });

  it("rethrows what it does not expect", async () => {
    vi.mocked(ownerStopOf).mockRejectedValue(new Error("boom"));

    await expect(read()).rejects.toThrow("boom");
  });
});
