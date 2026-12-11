import { hostname } from "node:os";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localFlagOn } from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { FAILED } from "./output.js";
import { judgeQueueRefusal } from "./spawn-judge-queue.js";

vi.mock("node:os", () => ({ hostname: vi.fn() }));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  localFlagOn: vi.fn(),
}));

const FS = { marker: "fs" } as unknown as CliDeps["fs"];
const deps = { fs: FS, root: vi.fn(() => Promise.resolve("/repo")) };

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(hostname).mockReset();
});

describe("with the judge queue on, a judge starts only on the judge host", () => {
  it("refuses a judge spawn on another host and names the label judge-ready", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    const refusal = await judgeQueueRefusal(deps, "judge");

    expect(refusal?.code).toBe(FAILED);
    expect(refusal?.error).toContain("`judge-ready`");
    expect(refusal?.error).toContain("`kore-agents`");
    expect(refusal?.error).toContain("No session was started.");
  });

  it("admits a judge spawn on the judge host", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-judge");

    expect(await judgeQueueRefusal(deps, "judge")).toBeUndefined();
  });

  it("reads the flag judge-queue from the local overlay of the repository", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    await judgeQueueRefusal(deps, "judge");

    expect(localFlagOn).toHaveBeenCalledWith(FS, "/repo", "judge-queue");
  });

  it("admits a judge spawn on another host while the flag is off, so the judge starts as it does today", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    expect(await judgeQueueRefusal(deps, "judge")).toBeUndefined();
  });

  it("admits a writer spawn on another host, since only judges wait on the queue", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    expect(await judgeQueueRefusal(deps, "writer")).toBeUndefined();
  });
});
