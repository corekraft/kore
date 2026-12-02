import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { terminalsFor, type SessionRegistry } from "../session/index.js";
import { paneEndsFor } from "./pane-ends.js";

const openRegistry = vi.hoisted(() =>
  vi.fn<(deps: unknown) => Promise<SessionRegistry>>(),
);

// ADR 0098: the registry and the terminals are other units, so they are mocked; this spec asserts how they are wired.
vi.mock("../session/index.js", () => ({
  SessionRegistry: { open: openRegistry },
  terminalsFor: vi.fn(),
}));

const registry = { read: vi.fn() } as unknown as SessionRegistry;
const terminals = { kill: vi.fn() };
let stderr: ReturnType<typeof vi.fn<(text: string) => void>>;
let deps: CliDeps;

beforeEach(() => {
  vi.resetAllMocks();
  stderr = vi.fn<(text: string) => void>();
  deps = { stderr } as unknown as CliDeps;
  openRegistry.mockResolvedValue(registry);
  vi.mocked(terminalsFor).mockReturnValue(terminals as never);
});

describe("paneEndsFor gives a run the pane ends it ends its sessions with", () => {
  it("opens the main checkout's session registry and the hc terminals over the caller's deps", async () => {
    const ends = await paneEndsFor(deps);

    expect(openRegistry).toHaveBeenCalledExactlyOnceWith(deps);
    expect(terminalsFor).toHaveBeenCalledExactlyOnceWith(deps);
    expect(ends.registry).toBe(registry);
    expect(ends.terminals).toBe(terminals);
  });

  it("reports what a pane it leaves alone writes on the command's own stderr", async () => {
    const ends = await paneEndsFor(deps);

    ends.stderr("left alone\n");

    expect(stderr).toHaveBeenCalledExactlyOnceWith("left alone\n");
  });

  it("lets the registry's refusal to open, with no main checkout, reach the caller", async () => {
    openRegistry.mockRejectedValue(new Error("Cannot find the main checkout"));

    await expect(paneEndsFor(deps)).rejects.toThrow(
      "Cannot find the main checkout",
    );
  });
});
