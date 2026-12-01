import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { SessionRegistry, type SessionRecord } from "./registry.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const HC_OPEN: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t7",
  name: "image-trust-writer",
  paneId: "t7",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};

beforeEach(() => {
  vi.mocked(mainRoot).mockResolvedValue("/main");
});

/** Opens the registry the way a command does, over the fake deps. */
async function openWith(deps: FakeDeps): Promise<SessionRegistry> {
  return SessionRegistry.open(deps);
}

describe("SessionRegistry.unavailable names the remedy for an open hc record", () => {
  it("names the record's real hc terminal to kill then remove only when your terminal spawned it, else another name", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readFile.mockResolvedValue(JSON.stringify(HC_OPEN));

    const registry = await openWith(deps);

    await expect(registry.unavailable("image-trust-writer")).resolves.toBe(
      "A session record for image-trust-writer (terminal t7) already exists and is not closed; if your terminal spawned it, run `session wait image-trust-writer`, then `hc kill t7` then `hc rm t7`, and the next spawn frees the name; otherwise pick another name.",
    );
  });
});
