import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  overlaysClaiming,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import { IdeaError } from "../idea/index.js";
import { recordedOutcomeReader, wiringValue } from "../outcome/index.js";
import type { Clock, FileSystem, Runner, RunResult } from "../runtime/index.js";
import { liveProofReaders, provenancePorts } from "./outcome-provenance.js";

interface HashStub {
  update(text: string, encoding: "utf8"): { digest(encoding: "hex"): string };
}

const hashes = vi.hoisted(() => ({
  create: vi.fn<(algorithm: string) => HashStub>(),
}));

vi.mock("node:crypto", () => ({ createHash: hashes.create }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  overlaysClaiming: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../outcome/index.js", () => ({
  PROVENANCE_FLAG: "proof-provenance",
  recordedOutcomeReader: vi.fn(),
  wiringValue: vi.fn(),
}));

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
const COMMIT = "c".repeat(40);
const DIGEST = "d".repeat(64);

function result(stdout: string, code = 0, stderr = ""): RunResult {
  return { stdout, stderr, code };
}

function fakeRunner(replies: Record<string, Partial<RunResult>>): Runner {
  return {
    run: vi.fn<Runner["run"]>((_command, args) =>
      Promise.resolve({ ...result(""), ...replies[args[0] ?? ""] }),
    ),
  };
}

function overlayWith(features: Record<string, boolean>): Overlay {
  return {
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features,
  };
}

function overlayAt(
  environment: string,
  kubeContext: string,
  features: Record<string, boolean>,
): Overlay {
  return { ...overlayWith(features), environment, kubeContext };
}

function overlaysNamed(overlays: Overlay[]): void {
  vi.mocked(environments).mockResolvedValue(
    overlays.map((overlay) => overlay.environment),
  );
  vi.mocked(readOverlay).mockImplementation((_fs, _root, environment) => {
    const overlay = overlays.find((found) => found.environment === environment);
    return overlay === undefined
      ? Promise.reject(new FlagError(`no overlay ${environment}`))
      : Promise.resolve(overlay);
  });
}

function fakeHash() {
  const digest = vi.fn(() => DIGEST);
  const update = vi.fn<HashStub["update"]>(() => ({ digest }));
  return { hash: { update }, update };
}

beforeEach(() => {
  vi.resetAllMocks();
  hashes.create.mockReturnValue(fakeHash().hash);
  vi.mocked(environments).mockResolvedValue(["local", "vps"]);
  vi.mocked(readOverlay).mockResolvedValue(
    overlayWith({ "proof-provenance": true }),
  );
  vi.mocked(wiringValue).mockReturnValue("wired");
  vi.mocked(overlaysClaiming).mockImplementation((name, overlays) =>
    overlays.filter((overlay) => overlay.kubeContext === name),
  );
});

describe("liveProofReaders gives a live proof's outcome reader, and a reader for proof-provenance, in the root", () => {
  const CLOCK: Clock = {
    now: () => new Date(0),
    sleep: () => Promise.resolve(),
  };

  it("reads the outcome through the outcome domain, over the root's ideas", () => {
    const reader = vi.fn();
    vi.mocked(recordedOutcomeReader).mockReturnValue(reader);
    expect(liveProofReaders(FS, CLOCK, ROOT).recordedOutcome).toBe(reader);
    expect(recordedOutcomeReader).toHaveBeenCalledWith(FS, CLOCK, ROOT);
  });

  it("reads proof-provenance from the local overlay in the root, when asked", async () => {
    expect(await liveProofReaders(FS, CLOCK, ROOT).provenance()).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(FS, ROOT, "local");
  });
});

describe("provenancePorts enabled", () => {
  it("is on when the local overlay turns proof-provenance on", async () => {
    expect(await provenancePorts(FS, fakeRunner({}), ROOT).enabled()).toBe(
      true,
    );
    expect(readOverlay).toHaveBeenCalledWith(FS, ROOT, "local");
  });

  it("is off when the local overlay turns it off or leaves it out", async () => {
    vi.mocked(readOverlay).mockResolvedValueOnce(
      overlayWith({ "proof-provenance": false }),
    );
    expect(await provenancePorts(FS, fakeRunner({}), ROOT).enabled()).toBe(
      false,
    );
    vi.mocked(readOverlay).mockResolvedValueOnce(overlayWith({}));
    expect(await provenancePorts(FS, fakeRunner({}), ROOT).enabled()).toBe(
      false,
    );
  });

  it("is off with no local overlay, and reads none", async () => {
    vi.mocked(environments).mockResolvedValueOnce(["vps"]);
    expect(await provenancePorts(FS, fakeRunner({}), ROOT).enabled()).toBe(
      false,
    );
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("refuses a local overlay that cannot be read, naming the fix", async () => {
    const message =
      "infra/environments/local/environment.yaml is not a JSON object";
    vi.mocked(readOverlay).mockRejectedValueOnce(new FlagError(message));
    const refusal = provenancePorts(FS, fakeRunner({}), ROOT).enabled();
    await expect(refusal).rejects.toThrow(IdeaError);
    await expect(refusal).rejects.toThrow(new IdeaError(message));
  });
});

describe("provenancePorts build", () => {
  it("is the HEAD commit when no tracked file has changes", async () => {
    const run = vi
      .fn<Runner["run"]>()
      .mockResolvedValueOnce(result(""))
      .mockResolvedValueOnce(result(`${COMMIT}\n`));
    expect(await provenancePorts(FS, { run }, ROOT).build()).toBe(COMMIT);
    expect(run).toHaveBeenNthCalledWith(
      1,
      "git",
      ["status", "--porcelain", "--untracked-files=no"],
      { cwd: ROOT },
    );
    expect(run).toHaveBeenNthCalledWith(2, "git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
    });
  });

  it("refuses a tree with uncommitted changes to tracked files, so the build is a commit", async () => {
    const runner = fakeRunner({
      status: { stdout: " M tools/harness/src/x.ts\n" },
    });
    await expect(provenancePorts(FS, runner, ROOT).build()).rejects.toThrow(
      /uncommitted changes/,
    );
  });

  it("refuses when git status fails, and names the checkout", async () => {
    const runner = fakeRunner({
      status: { code: 128, stderr: "not a git repository" },
    });
    await expect(provenancePorts(FS, runner, ROOT).build()).rejects.toThrow(
      /git status failed in \/repo/,
    );
  });

  it("refuses when HEAD does not name a commit, even with a clean tree", async () => {
    const runner = fakeRunner({ "rev-parse": { stdout: "not-a-sha\n" } });
    await expect(provenancePorts(FS, runner, ROOT).build()).rejects.toThrow(
      /did not name a commit/,
    );
  });
});

describe("provenancePorts wiring", () => {
  it("digests the proof environment's features and names the flag's state", async () => {
    vi.mocked(readOverlay).mockResolvedValueOnce(
      overlayWith({ zeta: false, "ingress-agentgateway": true }),
    );
    const { hash, update } = fakeHash();
    hashes.create.mockReturnValueOnce(hash);
    const wired = await provenancePorts(FS, fakeRunner({}), ROOT).wiring(
      "ingress-agentgateway",
      "local",
    );
    expect(wired).toBe("wired");
    expect(readOverlay).toHaveBeenCalledWith(FS, ROOT, "local");
    expect(hashes.create).toHaveBeenCalledWith("sha256");
    expect(update).toHaveBeenCalledWith(
      "ingress-agentgateway=true\nzeta=false\n",
      "utf8",
    );
    expect(wiringValue).toHaveBeenCalledWith(
      "ingress-agentgateway",
      true,
      `sha256:${DIGEST}`,
    );
  });

  it("names the flag as off when the overlay leaves it out", async () => {
    vi.mocked(readOverlay).mockResolvedValueOnce(overlayWith({}));
    await provenancePorts(FS, fakeRunner({}), ROOT).wiring("new-flag", "local");
    expect(wiringValue).toHaveBeenCalledWith(
      "new-flag",
      false,
      `sha256:${DIGEST}`,
    );
  });
});

describe("provenancePorts wiring by environment name", () => {
  it("reads the vps overlay for kore-vps, the kubeContext it names, and returns its flag state and digest", async () => {
    overlaysNamed([
      overlayAt("local", "k3d-kore-local", { flag: false }),
      overlayAt("vps", "kore-vps", { flag: true, zeta: false }),
    ]);
    const { hash, update } = fakeHash();
    hashes.create.mockReturnValueOnce(hash);
    const ports = provenancePorts(FS, fakeRunner({}), ROOT);
    expect(await ports.wiring("flag", "kore-vps")).toBe("wired");
    expect(readOverlay).toHaveBeenCalledWith(FS, ROOT, "vps");
    expect(update).toHaveBeenCalledWith("flag=true\nzeta=false\n", "utf8");
    expect(wiringValue).toHaveBeenCalledWith("flag", true, `sha256:${DIGEST}`);
  });

  it.each(["vps", "local"])(
    "reads the %s overlay by its own name, as before, and touches no other",
    async (environment) => {
      overlaysNamed([
        overlayAt("local", "k3d-kore-local", { flag: false }),
        overlayAt("vps", "kore-vps", { flag: true }),
      ]);
      await provenancePorts(FS, fakeRunner({}), ROOT).wiring(
        "flag",
        environment,
      );
      expect(readOverlay).toHaveBeenCalledTimes(1);
      expect(readOverlay).toHaveBeenCalledWith(FS, ROOT, environment);
    },
  );

  it("prefers an overlay directory named like the environment over another overlay's kubeContext", async () => {
    overlaysNamed([
      overlayAt("local", "vps", { flag: false }),
      overlayAt("vps", "kore-vps", { flag: true }),
    ]);
    await provenancePorts(FS, fakeRunner({}), ROOT).wiring("flag", "vps");
    expect(readOverlay).toHaveBeenCalledTimes(1);
    expect(wiringValue).toHaveBeenCalledWith("flag", true, `sha256:${DIGEST}`);
  });
});

describe("provenancePorts wiring refuses an environment name it cannot map", () => {
  it("refuses an environment name that is no overlay and no kubeContext, listing what exists and naming the fix", async () => {
    overlaysNamed([
      overlayAt("local", "k3d-kore-local", { flag: false }),
      overlayAt("vps", "kore-vps", { flag: true }),
    ]);
    const refusal = provenancePorts(FS, fakeRunner({}), ROOT).wiring(
      "flag",
      "nope",
    );
    await expect(refusal).rejects.toThrow(IdeaError);
    await expect(refusal).rejects.toThrow(
      /No overlay is named "nope".*kubeContext "nope".*local \(kubeContext k3d-kore-local\), vps \(kubeContext kore-vps\).*Record the proof under one of those names/,
    );
    expect(wiringValue).not.toHaveBeenCalled();
  });

  it("refuses an environment name that two overlays share as kubeContext, and names both overlays and the fix", async () => {
    overlaysNamed([
      overlayAt("local", "k3d-kore-local", { flag: false }),
      overlayAt("vps", "kore-vps", { flag: true }),
      overlayAt("vps-copy", "kore-vps", { flag: false }),
    ]);
    const refusal = provenancePorts(FS, fakeRunner({}), ROOT).wiring(
      "flag",
      "kore-vps",
    );
    await expect(refusal).rejects.toThrow(IdeaError);
    await expect(refusal).rejects.toThrow(
      /vps, vps-copy all set kubeContext "kore-vps".*Give each overlay its own kubeContext/,
    );
    expect(wiringValue).not.toHaveBeenCalled();
  });
});
