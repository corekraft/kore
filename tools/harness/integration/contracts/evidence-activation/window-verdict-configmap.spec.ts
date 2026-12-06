import { describe, expect, it } from "vitest";
import {
  writeVerdictConfigMap,
  type ConfigMapManifest,
  type VerdictConfigMapInput,
} from "../../../src/flag/index.js";

const NAMESPACE = "observability";
const APP = "hello-app";
const FLAG = "proof-provenance";
const RECORD =
  "infra/app-outcomes/local/hello-app/proof-provenance/window.json";

const ON = { "window-verdict-alerts": true };
const OFF = { "window-verdict-alerts": false };

const contractOutcomes = ["refuted", "inconclusive"] as const;
const contractWindows = ["dark", "flag-proof"] as const;

const verdictConfigMapName = (outcome: string, window: string): string =>
  `kore-window-verdict-${outcome}-${APP}-${FLAG}-${window}`;

const input = (
  verdict: VerdictConfigMapInput["verdict"],
  window: VerdictConfigMapInput["window"],
): VerdictConfigMapInput => ({
  verdict,
  app: APP,
  flag: FLAG,
  window,
  record: RECORD,
});

function recordingClient(): {
  client: {
    createConfigMap(manifest: ConfigMapManifest): Promise<"created" | "exists">;
  };
  created: ConfigMapManifest[];
} {
  const created: ConfigMapManifest[] = [];
  return {
    client: {
      createConfigMap: (manifest) => {
        if (created.some((m) => m.metadata.name === manifest.metadata.name)) {
          return Promise.resolve("exists");
        }
        created.push(manifest);
        return Promise.resolve("created");
      },
    },
    created,
  };
}

describe("the verdict ConfigMap contract: a refuted or inconclusive verdict in a dark or flag-proof window", () => {
  it.each(
    contractOutcomes.flatMap((outcome) =>
      contractWindows.map((window) => [outcome, window] as const),
    ),
  )(
    "with the flag on, a %s verdict in a %s window creates exactly one ConfigMap, named and placed as the contract states",
    async (outcome, window) => {
      const { client, created } = recordingClient();
      await writeVerdictConfigMap(
        { features: ON, client },
        input(outcome, window),
      );
      expect(created).toHaveLength(1);
      expect(created[0]?.metadata).toEqual({
        name: verdictConfigMapName(outcome, window),
        namespace: NAMESPACE,
      });
    },
  );

  it("with the flag on, a repeated verdict leaves the one ConfigMap it already has", async () => {
    const { client, created } = recordingClient();
    await writeVerdictConfigMap(
      { features: ON, client },
      input("refuted", "dark"),
    );
    await writeVerdictConfigMap(
      { features: ON, client },
      input("refuted", "dark"),
    );
    expect(created).toHaveLength(1);
  });

  it("with the flag on, a confirmed verdict creates no ConfigMap", async () => {
    const { client, created } = recordingClient();
    await writeVerdictConfigMap(
      { features: ON, client },
      input("confirmed", "dark"),
    );
    expect(created).toEqual([]);
  });

  it("with the flag off, no contract verdict creates a ConfigMap", async () => {
    const { client, created } = recordingClient();
    for (const outcome of contractOutcomes) {
      for (const window of contractWindows) {
        await writeVerdictConfigMap(
          { features: OFF, client },
          input(outcome, window),
        );
      }
    }
    expect(created).toEqual([]);
  });
});
