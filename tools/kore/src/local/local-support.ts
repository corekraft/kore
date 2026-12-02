import { vi } from "vitest";
import type { Environment, Repository } from "../config/index.js";
import {
  defaultPlatformDomain,
  lockRegistryHost,
} from "../platform-domain.fixtures.js";
import type {
  BuiltLocalImage,
  LockedImage,
  loadImageLock,
} from "../images/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

type ImageLock = Awaited<ReturnType<typeof loadImageLock>>;

export const digest = `sha256:${"a".repeat(64)}`;

export function noDaemon(): CommandError {
  return new CommandError("docker", ["image", "ls"], {
    stdout: "",
    stderr: "no daemon",
    code: 1,
  });
}

export function signedLocalLock(): string {
  return JSON.stringify(
    {
      version: 1,
      authorizedSigners: ["local-kore-key"],
      entries: {
        reference: {
          image: `${lockRegistryHost}/reference`,
          digest,
          signer: "local-kore-key",
        },
      },
    },
    null,
    2,
  );
}

export function fakeRunner() {
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  return { runner: { run } as Runner, run };
}

export function fakeRepository(
  environment: Partial<Environment> = {},
  root = "/repo",
): Repository {
  const domain = environment.platform?.domain ?? defaultPlatformDomain;
  return {
    root,
    versions: { tools: {}, kubernetes: "", components: {}, images: {} },
    seeds: { seeds: [] },
    readiness: { version: 1, requirements: [] },
    approved: { images: [] },
    catalog: { components: [] },
    flags: { flags: [] },
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      registry: { address: lockRegistryHost },
      platform: { domain, organizationId: "platform" },
      gateway: {
        namespace: "kore-system",
        name: "kore-gateway",
        port: 443,
      },
      secrets: {
        storeName: "kore-secrets",
        sourceNamespace: "kore-secret-source",
      },
      telemetry: { otlpEndpoint: `http://otel.${domain}:4318` },
      ...environment,
    },
  };
}

export function localLockPath(root = "/repo"): string {
  return `${root}/.kore/state/environments/local/local-images.lock.json`;
}

export function localPublicKeyPath(root = "/repo"): string {
  return `${root}/.kore/state/environments/local/local-signing.pub`;
}

export function imageLock(...applications: string[]): ImageLock {
  return {
    version: 1,
    authorizedSigners: ["local-kore-key"],
    entries: Object.fromEntries(
      applications.map((application) => [
        application,
        {
          image: `${lockRegistryHost}/${application}`,
          digest: `sha256:${"b".repeat(64)}`,
          signer: "local-kore-key",
        },
      ]),
    ),
  };
}

export function builtImage(application: string): BuiltLocalImage {
  const image: LockedImage = {
    reference: `${lockRegistryHost}/${application}@${digest}`,
    digest,
    signer: "local-kore-key",
  };
  return { image, publicKey: localPublicKeyPath() };
}
