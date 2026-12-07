import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { OWNER_PAGE_GATE_FLAG, ownerPageGateOn } from "./page-gate-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const FS = {} as FileSystem;
const ROOT = "/repo";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({ features: {} } as never);
});

describe("the owner-page-gate flag", () => {
  it("is named owner-page-gate in the catalog", () => {
    expect(OWNER_PAGE_GATE_FLAG).toBe("owner-page-gate");
  });

  it("is off when the local overlay does not set it, so the gate only reports", async () => {
    expect(await ownerPageGateOn(FS, ROOT)).toBe(false);
  });

  it("is off when the local overlay sets it to false", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      features: { "owner-page-gate": false },
    } as never);
    expect(await ownerPageGateOn(FS, ROOT)).toBe(false);
  });

  it("is on only when the local overlay sets it to true", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      features: { "owner-page-gate": true },
    } as never);
    expect(await ownerPageGateOn(FS, ROOT)).toBe(true);
  });

  it("is off when no local environment is declared, without reading an overlay", async () => {
    vi.mocked(environments).mockResolvedValue([]);
    vi.mocked(readOverlay).mockResolvedValue({
      features: { "owner-page-gate": true },
    } as never);
    expect(await ownerPageGateOn(FS, ROOT)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
