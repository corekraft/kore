import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled, valuesGatedOff } from "./features.js";
import { manifestImages } from "./manifest-images.js";
import { postgresqlImageMirrorFlag } from "./platform-mirror-args.js";
import type { ApprovedEntry } from "./approved.js";
import type { Environment, Repository } from "./types.js";

export interface MirrorRewriteInput {
  approved: ApprovedEntry[];
  mirror: string;
  overlays: unknown[];
  manifests?: string[];
  exempt: Record<string, string>;
}

interface Rewrite {
  name: string;
  digests: string[];
}

const sha = /sha256:[0-9a-f]{64}/g;

function nameOf(leaf: string, mirror: string): string | undefined {
  const path = mirror.slice(mirror.indexOf("/") + 1);
  for (const prefix of [mirror, path]) {
    const rest = leaf.startsWith(`${prefix}/`)
      ? leaf.slice(prefix.length + 1)
      : "";
    const name = /^([a-z0-9-]+)(?::[^@\s/]+)?(?:@sha256:[0-9a-f]{64})?$/.exec(
      rest,
    )?.[1];
    if (name) {
      return name;
    }
  }
  return undefined;
}

function rewritesIn(value: unknown, mirror: string): Rewrite[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => rewritesIn(item, mirror));
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  const children = Object.values(value);
  const strings = children.filter((c): c is string => typeof c === "string");
  const digests = strings.flatMap((text) => text.match(sha) ?? []);
  const own = strings.flatMap((text) => {
    const name = nameOf(text, mirror);
    return name ? [{ name, digests }] : [];
  });
  return [...own, ...children.flatMap((child) => rewritesIn(child, mirror))];
}

function manifestRewrites(mirror: string): (text: string) => Rewrite[] {
  return (text) =>
    manifestImages(text).flatMap((ref) => {
      const name = nameOf(ref, mirror);
      return name ? [{ name, digests: ref.match(sha) ?? [] }] : [];
    });
}

export function mirrorRewriteErrors(input: MirrorRewriteInput): string[] {
  const approved = new Map(input.approved.map((entry) => [entry.name, entry]));
  const rewrites = [
    ...input.overlays.flatMap((overlay) => rewritesIn(overlay, input.mirror)),
    ...(input.manifests ?? []).flatMap(manifestRewrites(input.mirror)),
  ];
  const rewritten = new Set(rewrites.map((rewrite) => rewrite.name));
  const drift = rewrites.flatMap(({ name, digests }) => {
    const pinned = approved.get(name)?.image.split("@")[1];
    return pinned === undefined
      ? []
      : [...new Set(digests)]
          .filter((digest) => digest !== pinned)
          .map(
            (digest) =>
              `${name}: rewrite digest ${digest} differs from the approved digest ${pinned}`,
          );
  });
  return [
    ...input.approved
      .filter(
        (entry) => !rewritten.has(entry.name) && !(entry.name in input.exempt),
      )
      .map(
        (entry) =>
          `${entry.name}: no managed rewrite to ${input.mirror}/${entry.name}; add it to the environment's mirror overlay or record why it is exempt`,
      ),
    ...[...rewritten]
      .filter((name) => !approved.has(name))
      .map(
        (name) =>
          `${name}: not in the approved list; the mirror holds only approved images`,
      ),
    ...drift,
    ...Object.keys(input.exempt)
      .filter((name) => rewritten.has(name))
      .map((name) => `${name}: has a rewrite; remove it from the exemptions`),
  ];
}

export const unmirroredImages: Record<string, string> = {
  "cnpg-postgresql-16":
    "the PostgreSQL chart takes the mirror only while postgresql-image-mirror is on",
  "cnpg-postgresql-17":
    "the PostgreSQL chart takes the mirror only while postgresql-image-mirror is on",
  "cnpg-postgresql-18":
    "the PostgreSQL chart takes the mirror only while postgresql-image-mirror is on",
  "kore-backup":
    "nothing deploys the backup image until the scheduled backup job is built (ADR 0155); the release's mirror job copies it, and an overlay rewrites it when the job lands",
  "canary-prober":
    "nothing deploys the prober image on a mirror environment yet; the release's mirror job copies it, and an overlay rewrites it when such an environment deploys it",
  keycloak:
    "nothing deploys the image until the Identity chart takes it behind a flag; the release's mirror job copies it, and an overlay rewrites it when the chart deploys it",
  "substrate-pools-node":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-podcertcontroller":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-ateapi":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-atecontroller":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-objectstore-plugin":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-database":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-golden-store":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-atelet":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-atenet":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-envoy-dataplane":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
  "substrate-ateworker-gvisor":
    "no mirror environment runs Agent Substrate while agent-substrate is off; the release's mirror job copies it, and an overlay rewrites it when such an environment turns it on",
};

function manifestText(
  repository: Repository,
): (source: string) => Promise<string[]> {
  return async (source) => {
    const root = join(repository.root, source);
    try {
      const names = await readdir(root, { recursive: true });
      return await Promise.all(
        names
          .filter((name) => /\.ya?ml$/.test(name))
          .map(async (name) => readFile(join(root, name), "utf8")),
      );
    } catch {
      return [];
    }
  };
}

function activeOverlayLayers(repository: Repository): string[] {
  const components = new Map(
    repository.catalog.components.map((component) => [
      component.name,
      component,
    ]),
  );
  return Object.entries(repository.environment.componentValues ?? {}).flatMap(
    ([name, layers]) => {
      const component = components.get(name);
      return layers.filter(
        (path) =>
          component === undefined ||
          !valuesGatedOff(repository.environment, component, path),
      );
    },
  );
}

const pullExempt: Record<string, string> = {
  "agent-runtime-service":
    "the agent-runtime service runs only on kore-nonprod, behind the agent-runtime-service flag, which is off in every environment; the release's mirror job copies it, and the exemption ends when a value pulls the image or the flag turns on, so an overlay rewrites it first",
  "agent-runtime-agent-sandbox":
    "agent substrate renders the agent sandbox image for the agent-runtime service, and no environment sets the value that pulls it; the release's mirror job copies it, and the exemption ends when a value pulls the image, so an overlay rewrites it first",
};

function namesImage(value: unknown, repository: string): boolean {
  if (typeof value === "string") {
    return (
      value === repository ||
      value.startsWith(`${repository}@`) ||
      value.startsWith(`${repository}:`)
    );
  }
  if (Array.isArray(value)) {
    return value.some((item) => namesImage(item, repository));
  }
  return (
    value !== null &&
    typeof value === "object" &&
    Object.values(value).some((child) => namesImage(child, repository))
  );
}

function pulled(
  environment: Environment,
  name: string,
  entry: ApprovedEntry | undefined,
  mirror: string,
  overlays: unknown[],
): boolean {
  if (
    name === "agent-runtime-service" &&
    featureEnabled(environment, "agent-runtime-service")
  ) {
    return true;
  }
  const upstream = entry?.image.split("@")[0]?.replace(/:[^/:]*$/, "");
  const repositories = [`${mirror}/${name}`, ...(upstream ? [upstream] : [])];
  return overlays.some((overlay) =>
    repositories.some((repository) => namesImage(overlay, repository)),
  );
}

function exemptImages(environment: Environment): Record<string, string> {
  if (!featureEnabled(environment, "agent-substrate")) {
    return unmirroredImages;
  }
  return Object.fromEntries(
    Object.entries(unmirroredImages).filter(
      ([name]) => !name.startsWith("substrate-"),
    ),
  );
}

function pulledExemptions(
  environment: Environment,
  mirror: string,
  approved: ApprovedEntry[],
  overlays: unknown[],
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(pullExempt).filter(
      ([name]) =>
        !pulled(
          environment,
          name,
          approved.find((entry) => entry.name === name),
          mirror,
          overlays,
        ),
    ),
  );
}

export function postgresqlImageMirrorErrors(
  environment: Environment,
): string[] {
  if (
    environment.platformMirror !== undefined ||
    !featureEnabled(environment, postgresqlImageMirrorFlag)
  ) {
    return [];
  }
  return [
    `${postgresqlImageMirrorFlag} is on in environment ${environment.name}, which names no platformMirror: add platformMirror to its overlay, or turn the flag off`,
  ];
}

export async function managedMirrorErrors(
  repository: Repository,
  approved: ApprovedEntry[],
): Promise<string[]> {
  const mirror = repository.environment.platformMirror;
  if (mirror === undefined) {
    return [];
  }
  const files = [...new Set(activeOverlayLayers(repository))];
  const overlays = await Promise.all(
    files.map(async (file) => {
      try {
        return JSON.parse(await readFile(join(repository.root, file), "utf8"));
      } catch {
        return undefined;
      }
    }),
  );
  const manifests = await Promise.all(
    Object.values(repository.environment.componentSources ?? {}).map(
      manifestText(repository),
    ),
  );
  return mirrorRewriteErrors({
    approved,
    mirror,
    overlays,
    manifests: manifests.flat(),
    exempt: {
      ...exemptImages(repository.environment),
      ...pulledExemptions(repository.environment, mirror, approved, overlays),
    },
  });
}
