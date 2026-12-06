import { describe, expect, it } from "vitest";
import { FlagError } from "./overlay.js";
import {
  VERDICT_CONFIGMAP_NAMESPACE,
  renderVerdictConfigMap,
  verdictConfigMap,
  verdictConfigMapName,
  type VerdictConfigMapInput,
} from "./verdict-configmap.js";

const RECORD =
  "infra/app-outcomes/local/hello-app/proof-provenance/window.json";

const INPUT: VerdictConfigMapInput = {
  verdict: "refuted",
  app: "hello-app",
  flag: "proof-provenance",
  window: "dark",
  record: RECORD,
};

describe("verdictConfigMapName names a window verdict as the signals-alerts contract states it", () => {
  it("is kore-window-verdict-<outcome>-<app>-<flag>-<window>", () => {
    expect(
      verdictConfigMapName("refuted", "hello-app", "proof-provenance", "dark"),
    ).toBe("kore-window-verdict-refuted-hello-app-proof-provenance-dark");
  });

  it("refuses a name that is not a valid Kubernetes name, naming it and how to fix it", () => {
    expect(() =>
      verdictConfigMapName("refuted", "Hello_App", "proof-provenance", "dark"),
    ).toThrow(FlagError);
    expect(() =>
      verdictConfigMapName("refuted", "Hello_App", "proof-provenance", "dark"),
    ).toThrow(/kore-window-verdict-refuted-Hello_App-proof-provenance-dark/);
  });

  it("refuses a name longer than 253 characters, the Kubernetes limit", () => {
    expect(() =>
      verdictConfigMapName("refuted", "a".repeat(250), "flag", "dark"),
    ).toThrow(FlagError);
  });
});

describe("verdictConfigMap builds one ConfigMap for each refuted or inconclusive verdict", () => {
  it.each([
    [
      "refuted",
      "dark",
      "kore-window-verdict-refuted-hello-app-proof-provenance-dark",
    ],
    [
      "refuted",
      "flag-proof",
      "kore-window-verdict-refuted-hello-app-proof-provenance-flag-proof",
    ],
    [
      "inconclusive",
      "dark",
      "kore-window-verdict-inconclusive-hello-app-proof-provenance-dark",
    ],
    [
      "inconclusive",
      "flag-proof",
      "kore-window-verdict-inconclusive-hello-app-proof-provenance-flag-proof",
    ],
  ] as const)(
    "a %s verdict in a %s window is a ConfigMap of that name in the observability namespace",
    (verdict, window, name) => {
      expect(verdictConfigMap({ ...INPUT, verdict, window })).toEqual({
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: { name, namespace: VERDICT_CONFIGMAP_NAMESPACE },
        data: { record: RECORD },
      });
    },
  );

  it("names the observability namespace the contract states", () => {
    expect(VERDICT_CONFIGMAP_NAMESPACE).toBe("observability");
  });

  it("holds the verdict's pointer and no store: its only data key is the record path", () => {
    const manifest = verdictConfigMap(INPUT);
    expect(Object.keys(manifest?.data ?? {})).toEqual(["record"]);
  });

  it("builds no ConfigMap for a confirmed verdict", () => {
    expect(
      verdictConfigMap({ ...INPUT, verdict: "confirmed" }),
    ).toBeUndefined();
  });
});

describe("renderVerdictConfigMap prints the ConfigMap the writer would create", () => {
  it("prints the manifest as JSON that parses back to the same manifest, ending in a newline", () => {
    const text = renderVerdictConfigMap(INPUT);
    expect(text?.endsWith("\n")).toBe(true);
    expect(JSON.parse(text ?? "null")).toEqual(verdictConfigMap(INPUT));
  });

  it("prints nothing for a confirmed verdict, since none would be written", () => {
    expect(
      renderVerdictConfigMap({ ...INPUT, verdict: "confirmed" }),
    ).toBeUndefined();
  });
});
