import { createHash } from "node:crypto";
import { vi } from "vitest";
import { assertExpectedCluster } from "../cluster/index.js";
import {
  assertAdmissionGateOpen,
  platformStatus,
  waitForHTTPRoute,
} from "../platform/index.js";
import { fakeRunner } from "./app-support.js";

export const rotationId = "0123456789abcdef";
export const rotatedAt = "2026-11-09T10:00:00.400Z";
export const stale = "2026-11-09T09:59:59Z|True|SecretSynced";
export const fresh = "2026-11-09T10:00:05Z|True|SecretSynced";

export function routeManifest(...names: string[]): string {
  return (
    names
      .map(
        (name) =>
          `---\napiVersion: gateway.networking.k8s.io/v1\nkind: HTTPRoute\nmetadata:\n  name: ${name}\nspec: {}\n`,
      )
      .join("") +
    "---\napiVersion: v1\nkind: Service\nmetadata:\n  name: not-a-route\n"
  );
}

export function secretRunner(
  source: string,
  externalSecret: (probe: number) => string,
) {
  let probes = 0;
  return fakeRunner((_command, args) => {
    if (args.includes("secret")) {
      return source;
    }
    if (args.includes("externalsecret") && args.includes("get")) {
      return externalSecret(probes++);
    }
    return "";
  });
}

export function fakeHash(hex: string): {
  update: ReturnType<typeof vi.fn>;
  digest: ReturnType<typeof vi.fn>;
} {
  const hash = { update: vi.fn(), digest: vi.fn(() => hex) };
  hash.update.mockReturnValue(hash);
  vi.mocked(createHash).mockReturnValue(
    hash as unknown as ReturnType<typeof createHash>,
  );
  return hash;
}

export const kubectl = (args: string[], capture = false) => [
  "kubectl",
  args,
  { capture },
];

export const component = (componentName: string, status: string, detail = "") =>
  ({ name: componentName, namespace: "kore-system", status, detail }) as never;

export function readinessDefaults(): void {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout"] });
  vi.setSystemTime(new Date("2026-11-09T10:00:00Z"));
  vi.mocked(assertExpectedCluster).mockResolvedValue();
  vi.mocked(platformStatus).mockResolvedValue([]);
  vi.mocked(assertAdmissionGateOpen).mockResolvedValue("g-abc");
  vi.mocked(waitForHTTPRoute).mockResolvedValue();
}
