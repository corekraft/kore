import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  liveRunFlags,
  progressOf,
  readManifest,
  readOverlay,
  recordedProofs,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import {
  LoopLanding,
  LoopProofLedger,
  LoopProofs,
  loopProofsOn,
  type TickCli,
} from "../orchestrator/index.js";
import type { Clock, FileSystem, IdSource, Runner } from "../runtime/index.js";
import { loopProofsFor } from "./orchestrate-tick-loop-proofs.js";
import { provenanceOn } from "./outcome-provenance.js";

vi.mock("../orchestrator/index.js", () => ({
  LoopLanding: vi.fn(),
  LoopProofLedger: vi.fn(),
  LoopProofs: vi.fn(),
  loopProofsOn: vi.fn(),
}));
vi.mock("../flag/index.js", () => ({
  LOCAL_ENVIRONMENT: "local",
  liveRunFlags: vi.fn(),
  progressOf: vi.fn(),
  readManifest: vi.fn(),
  readOverlay: vi.fn(),
  recordedProofs: vi.fn(),
}));
vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: "ledger.jsonl",
  Ledger: vi.fn(),
}));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));

const FS = {} as FileSystem;
const DEPS = {
  fs: FS,
  clock: { now: () => new Date("2026-12-04T23:30:00Z") } as unknown as Clock,
  ids: {} as IdSource,
  runner: {} as Runner,
  env: {},
};
const loopProofPanes = vi.fn();
const livePanes = vi.fn();
const spawn = vi.fn();
const close = vi.fn();
const loopProofReport = vi.fn();
const CLI = {
  loopProofPanes,
  livePanes,
  spawn,
  close,
  loopProofReport,
} as unknown as TickCli;

const row = (
  flag: string,
  over: { on?: boolean; proof?: string; waitsOn?: string[] } = {},
) => ({ flag, on: false, proof: "none", waitsOn: [], ...over });

const build = () => loopProofsFor(DEPS, "/repo", "/main", CLI);

async function ports() {
  await build();
  const built = vi.mocked(LoopProofs).mock.calls[0]?.[0];
  if (built === undefined) {
    throw new Error("no loop proof pass was built");
  }
  return built;
}

function overlayIs(production: boolean, features: object[] = []) {
  vi.mocked(readOverlay).mockResolvedValue({
    path: "overlay",
    features: {},
    production,
  } as never);
  vi.mocked(progressOf).mockReturnValue({
    environmentFlags: [],
    features,
  } as never);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loopProofsOn).mockResolvedValue(true);
  vi.mocked(liveRunFlags).mockResolvedValue(new Set());
});

describe("loopProofsFor", () => {
  it("builds no pass while loop-live-proofs is off", async () => {
    vi.mocked(loopProofsOn).mockResolvedValue(false);

    expect(await build()).toBeUndefined();
    expect(LoopProofs).not.toHaveBeenCalled();
  });

  it("waits for the local flags that are off, unproven and not blocked by another flag", async () => {
    overlayIs(false, [
      row("trust"),
      row("waived", { proof: "owner-waiver" }),
      row("proven", { proof: "live-run" }),
      row("on-already", { on: true }),
      row("blocked", { waitsOn: ["trust"] }),
    ]);

    expect(await (await ports()).waiting()).toEqual({
      production: false,
      flags: ["trust", "waived"],
    });
    expect(readOverlay).toHaveBeenCalledWith(FS, "/repo", "local");
    expect(readManifest).toHaveBeenCalledWith(FS, "/repo");
    expect(recordedProofs).toHaveBeenCalledWith(
      vi.mocked(IdeaRepository).mock.instances[0],
      "local",
      undefined,
      false,
    );
  });

  it("leaves out a flag whose live run is already recorded, refuted or not", async () => {
    overlayIs(false, [row("refuted"), row("fresh")]);
    vi.mocked(liveRunFlags).mockResolvedValue(new Set(["refuted"]));

    expect((await (await ports()).waiting()).flags).toEqual(["fresh"]);
    expect(liveRunFlags).toHaveBeenCalledWith(
      vi.mocked(IdeaRepository).mock.instances[0],
      "local",
    );
  });

  it("reports a local overlay marked production", async () => {
    overlayIs(true);

    expect((await (await ports()).waiting()).production).toBe(true);
  });
});

describe("loopProofsFor wiring", () => {
  it("sends panes, spawn, close and report to the tick cli and dates a run in UTC", async () => {
    const built = await ports();

    await built.panes();
    await built.ticketPanes();
    await built.spawn({ role: "writer", name: "n", issue: 1, brief: "" });
    await built.close("n");
    await built.reportOf("n");

    expect(loopProofPanes).toHaveBeenCalled();
    expect(livePanes).toHaveBeenCalled();
    expect(spawn).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith("n");
    expect(loopProofReport).toHaveBeenCalledWith("n");
    expect(built.today()).toBe("20261204");
  });

  it("sends marks to the ledger, landings to the lander, and reads provenance", async () => {
    vi.mocked(provenanceOn).mockResolvedValue(true);
    const built = await ports();
    const marks = { runs: vi.fn(), marked: vi.fn(), mark: vi.fn() };
    const landing = { land: vi.fn(), fileFailure: vi.fn(), pending: vi.fn() };
    Object.assign(
      vi.mocked(LoopProofLedger).mock.instances[0] as object,
      marks,
    );
    Object.assign(vi.mocked(LoopLanding).mock.instances[0] as object, landing);
    const request = { flag: "f" } as never;

    await built.runs();
    await built.pending();
    await built.marked("landed", "f", "d");
    await built.mark("started", "f", "d");
    await built.land(request);
    await built.fileFailure("f", "c", "r");

    expect(marks.runs).toHaveBeenCalled();
    expect(landing.pending).toHaveBeenCalled();
    expect(marks.marked).toHaveBeenCalledWith("landed", "f", "d");
    expect(marks.mark).toHaveBeenCalledWith("started", "f", "d");
    expect(landing.land).toHaveBeenCalledWith(request);
    expect(landing.fileFailure).toHaveBeenCalledWith("f", "c", "r");
    expect(await built.provenance()).toBe(true);
  });
});
