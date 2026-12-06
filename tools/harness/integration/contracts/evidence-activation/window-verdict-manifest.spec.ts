import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  writeVerdictManifest,
  type VerdictManifestInput,
  type VerdictManifestStore,
} from "../../../src/flag/index.js";

const NAMESPACE = "observability";
const APP = "hello-app";
const FLAG = "proof-provenance";
const RECORD =
  "infra/app-outcomes/local/hello-app/proof-provenance/window.json";
const START = "2026-11-23T10:00:00.000Z";
const TOKEN = "20261123t100000000z";

const ON = { "window-verdict-alerts": true };
const OFF = { "window-verdict-alerts": false };

const contractOutcomes = ["refuted", "inconclusive"] as const;
const contractWindows = ["dark", "flag-proof"] as const;

const verdictConfigMapName = (outcome: string, window: string): string =>
  `kore-window-verdict-${outcome}-${APP}-${FLAG}-${TOKEN}-${window}`;

const manifestPath = (outcome: string, window: string): string =>
  `infra/window-verdicts/local/${verdictConfigMapName(outcome, window)}.yaml`;

const input = (
  verdict: VerdictManifestInput["verdict"],
  window: VerdictManifestInput["window"],
): VerdictManifestInput => ({
  environment: "local",
  verdict,
  app: APP,
  flag: FLAG,
  window,
  start: START,
  record: RECORD,
});

function recordingStore(): {
  store: VerdictManifestStore;
  files: Map<string, string>;
} {
  const files = new Map<string, string>();
  return {
    files,
    store: {
      read: (path) => Promise.resolve(files.get(path)),
      write: (path, content) => {
        files.set(path, content);
        return Promise.resolve();
      },
    },
  };
}

describe("the verdict manifest contract: a refuted or inconclusive verdict in a dark or flag-proof window", () => {
  it.each(
    contractOutcomes.flatMap((outcome) =>
      contractWindows.map((window) => [outcome, window] as const),
    ),
  )(
    "with the flag on, a %s verdict in a %s window writes one manifest file that Argo can create as the contract's ConfigMap",
    async (outcome, window) => {
      const { store, files } = recordingStore();
      await writeVerdictManifest(
        { features: ON, store },
        input(outcome, window),
      );
      expect([...files.keys()]).toEqual([manifestPath(outcome, window)]);
      const manifest: unknown = JSON.parse(
        files.get(manifestPath(outcome, window)) ?? "",
      );
      expect(manifest).toEqual({
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: {
          name: verdictConfigMapName(outcome, window),
          namespace: NAMESPACE,
        },
        data: { record: RECORD },
      });
    },
  );

  it("with the flag on, a repeated verdict of the same manifest writes its file once", async () => {
    const { store, files } = recordingStore();
    const first = await writeVerdictManifest(
      { features: ON, store },
      input("refuted", "dark"),
    );
    const again = await writeVerdictManifest(
      { features: ON, store },
      input("refuted", "dark"),
    );
    expect(files.size).toBe(1);
    expect(first.written).toBe(true);
    expect(again).toEqual({ written: false, reason: "unchanged" });
  });

  it("with the flag on, a confirmed verdict writes no manifest file", async () => {
    const { store, files } = recordingStore();
    await writeVerdictManifest(
      { features: ON, store },
      input("confirmed", "dark"),
    );
    expect(files.size).toBe(0);
  });

  it("with the flag off, no contract verdict writes a manifest file", async () => {
    const { store, files } = recordingStore();
    for (const outcome of contractOutcomes) {
      for (const window of contractWindows) {
        await writeVerdictManifest(
          { features: OFF, store },
          input(outcome, window),
        );
      }
    }
    expect(files.size).toBe(0);
  });
});

describe("the verdict manifest path calls no kube client", () => {
  it.each([
    "../../../src/flag/verdict-manifest-file.ts",
    "../../../src/flag/verdict-configmap.ts",
  ])(
    "%s names no kubectl, kubeconfig, kube client, process, network or ConfigMap-create call",
    async (relative) => {
      const source = await readFile(new URL(relative, import.meta.url), "utf8");
      expect(source).not.toMatch(
        /kubectl|kubeconfig|kube-?client|@kubernetes|k8s|child_process|node:net|node:http|fetch\(|createConfigMap/i,
      );
    },
  );
});
