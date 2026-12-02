import { vi } from "vitest";
import type { LockedImage } from "../images/index.js";
import type { Repository } from "../config/index.js";
import {
  defaultPlatformDomain,
  lockRegistryHost,
} from "../platform-domain.fixtures.js";
import type { Runner } from "../runtime/index.js";

export type Run = Runner["run"];

export const digest = "sha256:" + "a".repeat(64);
export const reference = `${lockRegistryHost}/reference@${digest}`;

export function errno(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

export function fakeImage(
  signer = "release@kore.dev",
  imageReference = reference,
): LockedImage {
  return { reference: imageReference, digest, signer } as LockedImage;
}

export function fakeRunner(
  stdout: (command: string, args: readonly string[]) => string = () => "",
) {
  const run = vi.fn<Run>(async (command, args) => ({
    stdout: stdout(command, args),
    stderr: "",
    code: 0,
  }));
  return { runner: { run } as Runner, run };
}

export function fakeRepository(
  environment: Record<string, unknown> = {},
  root = "/repo",
): Repository {
  return {
    root,
    catalog: { components: [] },
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      platform: { domain: defaultPlatformDomain, organizationId: "platform" },
      gateway: {
        name: "kore-gateway",
        namespace: "kore-system",
      },
      secrets: {
        storeName: "kore-store",
        sourceNamespace: "kore-secret-source",
      },
      telemetry: { otlpEndpoint: "http://otel.kore-system:4318" },
      ...environment,
    },
  } as unknown as Repository;
}
