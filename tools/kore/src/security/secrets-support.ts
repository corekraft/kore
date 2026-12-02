import { vi } from "vitest";
import type { Run } from "./security-support.js";

export const NOW = "2026-11-13T10:00:00.000Z";
export const TOKEN = "ab".repeat(32);
export const ROTATION_ID = "01".repeat(8);
export const OTHER_TOKEN = "b".repeat(64);
export const NAMESPACE = "kore-secret-source";
export const CONTEXT = "k3d-kore-local";
export const STATE_DIR = "/repo/.kore/state/environments/local";
export const TOKEN_PATH = `${STATE_DIR}/reference-api-token`;
export const SECRETS_DIR = "/repo/infra/environments/local/secrets";

export function cluster({
  sourceExists = false,
  externalSecret = false,
}: { sourceExists?: boolean; externalSecret?: boolean } = {}) {
  return (command: string, args: readonly string[]): string => {
    if (command === "sops") {
      return `decrypted:${args[1]}`;
    }
    if (args.includes("externalsecret")) {
      return externalSecret
        ? "externalsecret.external-secrets.io/reference-app\n"
        : "";
    }
    if (args.includes("secret") && args.includes("reference-app")) {
      return sourceExists ? "secret/reference-app\n" : "";
    }
    return "";
  };
}

export function referenceSecret(token: string, rotationId: string) {
  return {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: "reference-app",
      namespace: NAMESPACE,
      labels: { "platform.kore.dev/secret-source": "true" },
      annotations: {
        "platform.kore.dev/rotation-id": rotationId,
        "platform.kore.dev/rotated-at": NOW,
      },
    },
    type: "Opaque",
    data: { API_TOKEN: Buffer.from(token).toString("base64") },
  };
}

export function sourceApplies(run: ReturnType<typeof vi.fn<Run>>) {
  return run.mock.calls.flatMap(([command, , options]) =>
    command === "kubectl" && options?.input?.startsWith("{")
      ? [JSON.parse(options.input)]
      : [],
  );
}
