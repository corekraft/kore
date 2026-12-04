import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { decisionBriefDedupeOn } from "./brief-dedupe-flag.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const FS = {} as FileSystem;

const overlay = (features: Record<string, boolean>) =>
  ({ features }) as unknown as Awaited<ReturnType<typeof readOverlay>>;

beforeEach(() => {
  vi.mocked(environments).mockResolvedValue(["local"]);
});

describe("decisionBriefDedupeOn", () => {
  it("is on only when the local overlay sets decision-brief-dedupe to true", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "decision-brief-dedupe": true }),
    );

    expect(await decisionBriefDedupeOn(FS, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(FS, "/repo", "local");
  });

  it("is off when the overlay does not set it", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));

    expect(await decisionBriefDedupeOn(FS, "/repo")).toBe(false);
  });

  it("is off with no local environment", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    expect(await decisionBriefDedupeOn(FS, "/repo")).toBe(false);
  });
});
