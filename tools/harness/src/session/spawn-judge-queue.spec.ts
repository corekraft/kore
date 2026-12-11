import { hostname } from "node:os";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { judgeHostOf, localFlagOn } from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { FAILED } from "./output.js";
import { judgeQueueRefusal } from "./spawn-judge-queue.js";

vi.mock("node:os", () => ({ hostname: vi.fn() }));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  localFlagOn: vi.fn(),
  judgeHostOf: vi.fn(),
}));

const FS = { marker: "fs" } as unknown as CliDeps["fs"];
const DEFAULTS = "infra/hosts/vps/roles/judge/defaults/main.yaml";
const DEFAULTS_TEXT = "judge_name: kore-judge\njudge_image: x\n";
const readFile = vi.fn<(path: string) => Promise<string>>();
const deps = {
  fs: { ...FS, readFile } as unknown as CliDeps["fs"],
  root: vi.fn(() => Promise.resolve("/repo")),
};

function judgeHostIs(host: string | undefined): void {
  vi.mocked(judgeHostOf).mockReturnValue(host);
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(hostname).mockReset();
  vi.mocked(judgeHostOf).mockReset();
  readFile.mockReset();
  readFile.mockResolvedValue(DEFAULTS_TEXT);
  judgeHostIs("kore-judge");
});

describe("with the judge queue on, a judge starts only on the judge host", () => {
  it("refuses a judge spawn on another host, names the label judge-ready, and names both hosts", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    const refusal = await judgeQueueRefusal(deps, "judge");

    expect(refusal?.code).toBe(FAILED);
    expect(refusal?.error).toContain("`judge-ready`");
    expect(refusal?.error).toContain("`kore-agents`");
    expect(refusal?.error).toContain("`kore-judge`");
    expect(refusal?.error).toContain("No session was started.");
  });

  it("admits a judge spawn on the judge host that the defaults name", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-judge");

    expect(await judgeQueueRefusal(deps, "judge")).toBeUndefined();
  });

  it("takes the judge host from the text of the defaults file, not from a name fixed in the code", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("build-box");
    readFile.mockResolvedValue("judge_name: build-box\n");
    judgeHostIs("build-box");

    expect(await judgeQueueRefusal(deps, "judge")).toBeUndefined();
    expect(judgeHostOf).toHaveBeenCalledWith("judge_name: build-box\n");
  });

  it("reads the flag judge-queue from the local overlay of the repository", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    await judgeQueueRefusal(deps, "judge");

    expect(localFlagOn).toHaveBeenCalledWith(deps.fs, "/repo", "judge-queue");
  });

  it("refuses when the defaults file names no judge_name, and names the file", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");
    judgeHostIs(undefined);

    const refusal = await judgeQueueRefusal(deps, "judge");

    expect(refusal?.code).toBe(FAILED);
    expect(refusal?.error).toContain("judge_name");
    expect(refusal?.error).toContain(DEFAULTS);
  });

  it("refuses when the defaults file does not exist, and names the file", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");
    readFile.mockRejectedValue(
      Object.assign(new Error("no such file"), { code: "ENOENT" }),
    );

    const refusal = await judgeQueueRefusal(deps, "judge");

    expect(refusal?.code).toBe(FAILED);
    expect(refusal?.error).toContain(DEFAULTS);
    expect(refusal?.error).toContain("does not exist");
    expect(judgeHostOf).not.toHaveBeenCalled();
  });

  it("rethrows a read error that is not a missing file, so the real cause surfaces", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");
    readFile.mockRejectedValue(
      Object.assign(new Error("permission denied"), { code: "EACCES" }),
    );

    await expect(judgeQueueRefusal(deps, "judge")).rejects.toThrow(
      "permission denied",
    );
  });
});

describe("the judge queue leaves every other spawn as it is", () => {
  it("admits a judge spawn on another host while the flag is off, and reads no defaults file", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    expect(await judgeQueueRefusal(deps, "judge")).toBeUndefined();
    expect(readFile).not.toHaveBeenCalled();
  });

  it("admits a writer spawn on another host, since only judges wait on the queue", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(hostname).mockReturnValue("kore-agents");

    expect(await judgeQueueRefusal(deps, "writer")).toBeUndefined();
  });
});
