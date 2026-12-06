import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "./overlay.js";
import {
  renderVerdictConfigMap,
  verdictConfigMapName,
  type VerdictConfigMapInput,
} from "./verdict-configmap.js";
import {
  VERDICT_MANIFEST_DIR,
  verdictManifestPath,
  writeVerdictManifest,
  type VerdictManifestStore,
} from "./verdict-manifest-file.js";

vi.mock("./verdict-configmap.js");

const START = "2026-11-23T10:00:00.000Z";
const NAME =
  "kore-window-verdict-refuted-hello-app-proof-provenance-20261123t100000000z-dark";
const RECORD =
  "infra/app-outcomes/local/hello-app/proof-provenance/window.json";
const PATH = `${VERDICT_MANIFEST_DIR}/local/${NAME}.yaml`;
const CONTENT = `{\n  "apiVersion": "v1"\n}\n`;

const ON = { "window-verdict-alerts": true };
const OFF = { "window-verdict-alerts": false };

const INPUT = {
  environment: "local",
  verdict: "refuted",
  app: "hello-app",
  flag: "proof-provenance",
  window: "dark",
  start: START,
  record: RECORD,
} as const satisfies VerdictConfigMapInput & { environment: string };

function fakeStore(initial: Record<string, string> = {}): {
  store: VerdictManifestStore;
  files: Map<string, string>;
  read: ReturnType<typeof vi.fn>;
  write: ReturnType<typeof vi.fn>;
} {
  const files = new Map(Object.entries(initial));
  const read = vi.fn((path: string) => Promise.resolve(files.get(path)));
  const write = vi.fn((path: string, content: string) => {
    files.set(path, content);
    return Promise.resolve();
  });
  return { store: { read, write }, files, read, write };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verdictConfigMapName).mockReturnValue(NAME);
  vi.mocked(renderVerdictConfigMap).mockReturnValue(CONTENT);
});

describe("verdictManifestPath names the git file for a verdict ConfigMap in the directory of its environment", () => {
  it("places the manifest under the environment directory, named as the ConfigMap", () => {
    expect(verdictManifestPath("local", NAME)).toBe(PATH);
  });

  it("refuses an environment name that is not a lowercase name, before any file is named", () => {
    expect(() => verdictManifestPath("Local/../x", NAME)).toThrow(FlagError);
  });
});

describe("writeVerdictManifest writes the verdict's manifest file while window-verdict-alerts is on", () => {
  it("writes one manifest file for a refuted verdict, at the environment path, with the rendered ConfigMap", async () => {
    const { store, write } = fakeStore();
    const result = await writeVerdictManifest({ features: ON, store }, INPUT);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(PATH, CONTENT);
    expect(result).toEqual({ written: true, path: PATH, replaced: false });
  });

  it("names the file by the window start, so a new window of the same kind is a new file", async () => {
    const { store } = fakeStore();
    await writeVerdictManifest({ features: ON, store }, INPUT);
    expect(vi.mocked(verdictConfigMapName)).toHaveBeenCalledWith(
      "refuted",
      "hello-app",
      "proof-provenance",
      "dark",
      START,
    );
  });

  it("writes one manifest file for an inconclusive verdict", async () => {
    const { store, write } = fakeStore();
    const inconclusive = { ...INPUT, verdict: "inconclusive" as const };
    await writeVerdictManifest({ features: ON, store }, inconclusive);
    expect(vi.mocked(renderVerdictConfigMap)).toHaveBeenCalledWith(
      inconclusive,
    );
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("writes nothing for a confirmed verdict, which has no ConfigMap", async () => {
    vi.mocked(renderVerdictConfigMap).mockReturnValue(undefined);
    const { store, write, read } = fakeStore();
    const result = await writeVerdictManifest(
      { features: ON, store },
      { ...INPUT, verdict: "confirmed" },
    );
    expect(write).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(result).toEqual({ written: false, reason: "confirmed" });
  });

  it("leaves a file that already holds the same manifest alone, so a rerun changes nothing", async () => {
    const { store, write } = fakeStore({ [PATH]: CONTENT });
    const result = await writeVerdictManifest({ features: ON, store }, INPUT);
    expect(write).not.toHaveBeenCalled();
    expect(result).toEqual({ written: false, reason: "unchanged" });
  });

  it("replaces a file that holds a different record under the same name, and says so", async () => {
    const { store, write } = fakeStore({ [PATH]: "{}\n" });
    const result = await writeVerdictManifest({ features: ON, store }, INPUT);
    expect(write).toHaveBeenCalledWith(PATH, CONTENT);
    expect(result).toEqual({ written: true, path: PATH, replaced: true });
  });
});

describe("writeVerdictManifest writes nothing while window-verdict-alerts is off", () => {
  it("touches neither the store nor the renderer for a refuted verdict", async () => {
    const { store, read, write } = fakeStore();
    const result = await writeVerdictManifest({ features: OFF, store }, INPUT);
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(vi.mocked(renderVerdictConfigMap)).not.toHaveBeenCalled();
    expect(result).toEqual({ written: false, reason: "flag-off" });
  });

  it("treats an absent flag as off", async () => {
    const { store, write } = fakeStore();
    const result = await writeVerdictManifest({ features: {}, store }, INPUT);
    expect(write).not.toHaveBeenCalled();
    expect(result).toEqual({ written: false, reason: "flag-off" });
  });
});
