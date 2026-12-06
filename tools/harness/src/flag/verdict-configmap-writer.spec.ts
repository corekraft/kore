import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeConfigMapClient } from "./flag-support.js";
import {
  verdictConfigMap,
  type ConfigMapManifest,
  type VerdictConfigMapInput,
} from "./verdict-configmap.js";
import { writeVerdictConfigMap } from "./verdict-configmap-writer.js";

vi.mock("./verdict-configmap.js");

const NAME = "kore-window-verdict-refuted-hello-app-proof-provenance-dark";
const RECORD =
  "infra/app-outcomes/local/hello-app/proof-provenance/window.json";

const ON = { "window-verdict-alerts": true };
const OFF = { "window-verdict-alerts": false };

const INPUT: VerdictConfigMapInput = {
  verdict: "refuted",
  app: "hello-app",
  flag: "proof-provenance",
  window: "dark",
  record: RECORD,
};

const MANIFEST: ConfigMapManifest = {
  apiVersion: "v1",
  kind: "ConfigMap",
  metadata: { name: NAME, namespace: "observability" },
  data: { record: RECORD },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verdictConfigMap).mockReturnValue(MANIFEST);
});

describe("writeVerdictConfigMap creates the verdict's ConfigMap while its flag is on", () => {
  it("creates exactly one ConfigMap through the client for a refuted verdict", async () => {
    const { client, created } = fakeConfigMapClient();
    const result = await writeVerdictConfigMap({ features: ON, client }, INPUT);
    expect(created).toEqual([MANIFEST]);
    expect(result).toEqual({ written: true, name: NAME });
  });

  it("creates exactly one ConfigMap through the client for an inconclusive verdict", async () => {
    const { client, created } = fakeConfigMapClient();
    const inconclusive = { ...INPUT, verdict: "inconclusive" as const };
    const result = await writeVerdictConfigMap(
      { features: ON, client },
      inconclusive,
    );
    expect(vi.mocked(verdictConfigMap)).toHaveBeenCalledWith(inconclusive);
    expect(created).toHaveLength(1);
    expect(result.written).toBe(true);
  });

  it("creates nothing for a confirmed verdict, which has no ConfigMap", async () => {
    vi.mocked(verdictConfigMap).mockReturnValue(undefined);
    const { client, created } = fakeConfigMapClient();
    const result = await writeVerdictConfigMap(
      { features: ON, client },
      { ...INPUT, verdict: "confirmed" },
    );
    expect(created).toEqual([]);
    expect(result).toEqual({ written: false, reason: "confirmed" });
  });

  it("writes the same verdict twice as one ConfigMap: the second write reports it exists and creates nothing", async () => {
    const { client, created } = fakeConfigMapClient();
    await writeVerdictConfigMap({ features: ON, client }, INPUT);
    const again = await writeVerdictConfigMap({ features: ON, client }, INPUT);
    expect(created).toEqual([MANIFEST]);
    expect(again).toEqual({ written: false, reason: "exists" });
  });

  it("rethrows a client failure, reports no success, and names nothing as written", async () => {
    const failure = new Error("the API server refused the create");
    const { client } = fakeConfigMapClient(failure);
    await expect(
      writeVerdictConfigMap({ features: ON, client }, INPUT),
    ).rejects.toBe(failure);
  });
});

describe("writeVerdictConfigMap with its flag off writes nothing and changes nothing", () => {
  it("calls no client and reports the flag as the reason", async () => {
    const { client, created } = fakeConfigMapClient();
    const result = await writeVerdictConfigMap(
      { features: OFF, client },
      INPUT,
    );
    expect(created).toEqual([]);
    expect(result).toEqual({ written: false, reason: "flag-off" });
  });

  it("treats a flag the overlay does not declare as off", async () => {
    const { client, created } = fakeConfigMapClient();
    const result = await writeVerdictConfigMap({ features: {}, client }, INPUT);
    expect(created).toEqual([]);
    expect(result).toEqual({ written: false, reason: "flag-off" });
  });

  it("reads only window-verdict-alerts, so another flag on does not turn the writer on", async () => {
    const { client, created } = fakeConfigMapClient();
    const result = await writeVerdictConfigMap(
      { features: { "event-push-target": true }, client },
      INPUT,
    );
    expect(created).toEqual([]);
    expect(result).toEqual({ written: false, reason: "flag-off" });
  });

  it("does not build the ConfigMap, so an input it could not name is not an error", async () => {
    const { client } = fakeConfigMapClient();
    const result = await writeVerdictConfigMap(
      { features: OFF, client },
      { ...INPUT, app: "Hello_App" },
    );
    expect(vi.mocked(verdictConfigMap)).not.toHaveBeenCalled();
    expect(result).toEqual({ written: false, reason: "flag-off" });
  });
});
