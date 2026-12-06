import { describe, expect, it, vi } from "vitest";
import {
  LiveProofs,
  liveProofsOn,
  type TickCli,
} from "../orchestrator/index.js";
import type { FileSystem } from "../runtime/index.js";
import { liveProofsFor } from "./orchestrate-tick-live.js";
import { provenanceOn } from "./outcome-provenance.js";

vi.mock("../orchestrator/index.js", () => ({
  LiveProofs: vi.fn(),
  liveProofsOn: vi.fn(),
}));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));

const ROOT = "/repo";
const FS: FileSystem = {
  readFile: vi.fn(),
  readLines: vi.fn(),
  writeFile: vi.fn(),
  createFile: vi.fn(),
  appendFile: vi.fn(),
  exists: vi.fn(),
  readdir: vi.fn(),
  remove: vi.fn(),
  readlink: vi.fn(),
  mtimeMs: vi.fn(),
  isDirectory: vi.fn(),
  readHead: vi.fn(),
  readFrom: vi.fn(),
  hasGlobMatch: vi.fn(),
};
const DEPS = { fs: FS };

function fakeCli() {
  const livePanes = vi.fn().mockResolvedValue([]);
  const spawn = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn().mockResolvedValue(undefined);
  const loopProofPanes = vi.fn().mockResolvedValue([]);
  const cli: Pick<TickCli, "livePanes" | "loopProofPanes" | "spawn" | "close"> =
    {
      livePanes,
      loopProofPanes,
      spawn,
      close,
    };
  return { cli, livePanes, loopProofPanes, spawn, close };
}

describe("liveProofsFor while tick-live-proofs is off", () => {
  it("builds no live-proof pass, so no ticket is taken", async () => {
    vi.mocked(liveProofsOn).mockResolvedValue(false);

    expect(await liveProofsFor(DEPS, ROOT, fakeCli().cli)).toBeUndefined();
    expect(liveProofsOn).toHaveBeenCalledWith(FS, ROOT);
    expect(LiveProofs).not.toHaveBeenCalled();
  });
});

describe("liveProofsFor while tick-live-proofs is on", () => {
  it("builds one live-proof pass whose panes, spawn and close go to the tick cli", async () => {
    vi.mocked(liveProofsOn).mockResolvedValue(true);
    const { cli, livePanes, loopProofPanes, spawn, close } = fakeCli();

    const pass = await liveProofsFor(DEPS, ROOT, cli);
    expect(pass).toBe(vi.mocked(LiveProofs).mock.instances[0]);
    expect(LiveProofs).toHaveBeenCalledTimes(1);
    const ports = vi.mocked(LiveProofs).mock.calls[0]?.[0];
    await ports?.panes();
    await ports?.spawn({
      role: "writer",
      name: "live-proof-8",
      issue: 8,
      brief: "",
    });
    await ports?.close("live-proof-8");
    await ports?.loopPanes();
    expect(loopProofPanes).toHaveBeenCalledTimes(1);
    expect(livePanes).toHaveBeenCalledTimes(1);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith("live-proof-8");
  });

  it("reads proof-provenance from the checkout's overlay when the brief is built", async () => {
    vi.mocked(liveProofsOn).mockResolvedValue(true);
    vi.mocked(provenanceOn).mockResolvedValue(true);

    await liveProofsFor(DEPS, ROOT, fakeCli().cli);
    const ports = vi.mocked(LiveProofs).mock.calls[0]?.[0];

    expect(await ports?.provenance()).toBe(true);
    expect(provenanceOn).toHaveBeenCalledWith(FS, ROOT);
  });
});
