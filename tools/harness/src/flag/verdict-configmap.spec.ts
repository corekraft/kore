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
const START = "2026-11-23T10:00:00.000Z";
const LATER_START = "2026-11-24T10:00:00.000Z";
const TOKEN = "20261123t100000000z";

const INPUT: VerdictConfigMapInput = {
  verdict: "refuted",
  app: "hello-app",
  flag: "proof-provenance",
  window: "dark",
  start: START,
  record: RECORD,
};

const nameOf = (
  outcome: VerdictConfigMapInput["verdict"],
  window: VerdictConfigMapInput["window"],
  start: string,
): string =>
  verdictConfigMapName(outcome, "hello-app", "proof-provenance", window, start);

describe("verdictConfigMapName names a window verdict as the signals-alerts contract states it", () => {
  it("is kore-window-verdict-<outcome>-<app>-<flag>-<token>-<window>, the token being the window start stamp", () => {
    expect(nameOf("refuted", "dark", START)).toBe(
      `kore-window-verdict-refuted-hello-app-proof-provenance-${TOKEN}-dark`,
    );
  });

  it("takes the token from the start stamp of the outcome record's file name, lowercased and letters and digits only", () => {
    expect(nameOf("refuted", "dark", START)).toContain(`-${TOKEN}-dark`);
    expect(TOKEN).toMatch(/^[a-z0-9]+$/);
  });
});

describe("verdictConfigMapName gives each window and each outcome its own name", () => {
  it("gives two windows of one kind two names, so the age rule sees the newer one as new", () => {
    expect(nameOf("refuted", "dark", LATER_START)).not.toBe(
      nameOf("refuted", "dark", START),
    );
  });

  it("gives one window one name, so a repeat judgment of the same window to the same outcome keeps it", () => {
    expect(nameOf("refuted", "dark", START)).toBe(
      nameOf("refuted", "dark", START),
    );
  });

  it("gives a different outcome for the same window a different name, so it gives its own notice", () => {
    expect(nameOf("inconclusive", "dark", START)).not.toBe(
      nameOf("refuted", "dark", START),
    );
  });
});

describe("verdictConfigMapName refuses what cannot be a Kubernetes name or a window start", () => {
  it("refuses a name that is not a valid Kubernetes name, naming it and how to fix it", () => {
    expect(() =>
      verdictConfigMapName(
        "refuted",
        "Hello_App",
        "proof-provenance",
        "dark",
        START,
      ),
    ).toThrow(FlagError);
    expect(() =>
      verdictConfigMapName(
        "refuted",
        "Hello_App",
        "proof-provenance",
        "dark",
        START,
      ),
    ).toThrow(
      new RegExp(
        `kore-window-verdict-refuted-Hello_App-proof-provenance-${TOKEN}-dark`,
      ),
    );
  });

  it("refuses a window start that is not a time, naming it and how to fix it", () => {
    expect(() => nameOf("refuted", "dark", "not-a-time")).toThrow(FlagError);
    expect(() => nameOf("refuted", "dark", "not-a-time")).toThrow(/not-a-time/);
  });

  it("refuses a name longer than 253 characters, the Kubernetes limit", () => {
    expect(() =>
      verdictConfigMapName("refuted", "a".repeat(250), "flag", "dark", START),
    ).toThrow(FlagError);
  });
});

describe("verdictConfigMap builds one ConfigMap for each refuted or inconclusive verdict", () => {
  it.each([
    [
      "refuted",
      "dark",
      `kore-window-verdict-refuted-hello-app-proof-provenance-${TOKEN}-dark`,
    ],
    [
      "refuted",
      "flag-proof",
      `kore-window-verdict-refuted-hello-app-proof-provenance-${TOKEN}-flag-proof`,
    ],
    [
      "inconclusive",
      "dark",
      `kore-window-verdict-inconclusive-hello-app-proof-provenance-${TOKEN}-dark`,
    ],
    [
      "inconclusive",
      "flag-proof",
      `kore-window-verdict-inconclusive-hello-app-proof-provenance-${TOKEN}-flag-proof`,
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
