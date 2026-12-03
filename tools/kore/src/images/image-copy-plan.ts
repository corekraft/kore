export const ghcrOrganization = "corekraft";
export const ghcrHost = "ghcr.io";
export const revertTargetCount = 3;

const digestPattern = /^sha256:[0-9a-f]{64}$/;
const componentNames = ["frontend", "bff"] as const;
type ComponentName = (typeof componentNames)[number];

export interface ReleaseComponent {
  digest: string;
  attestation: string;
  rejected: string[];
}

export interface ServiceRelease {
  service: string;
  components: Partial<Record<ComponentName, ReleaseComponent>>;
}

export interface Artifact {
  repository: string;
  digest: string;
  origin: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseComponent(
  name: ComponentName,
  value: unknown,
  file: string,
): ReleaseComponent {
  const where = `${file}: spec.components.${name}`;
  if (!isRecord(value)) {
    throw new Error(`${where} must be an object`);
  }
  if (
    typeof value["digest"] !== "string" ||
    !digestPattern.test(value["digest"])
  ) {
    throw new Error(
      `${where}.digest must match ^sha256:[0-9a-f]{64}$ (the image digest: sha256, a colon, then 64 lowercase hex characters)`,
    );
  }
  if (typeof value["attestation"] !== "string") {
    throw new Error(`${where}.attestation is required`);
  }
  const rejected = value["rejected"] ?? [];
  if (!Array.isArray(rejected)) {
    throw new Error(`${where}.rejected must be a list of digests`);
  }
  rejected.forEach((digest: unknown, index) => {
    if (typeof digest !== "string" || !digestPattern.test(digest)) {
      throw new Error(
        `${where}.rejected[${index}] must match ^sha256:[0-9a-f]{64}$`,
      );
    }
  });
  attestationArtifact(value["attestation"], `${where}.attestation`);
  return {
    digest: value["digest"],
    attestation: value["attestation"],
    rejected: rejected as string[],
  };
}

export function parseRelease(manifest: unknown, file: string): ServiceRelease {
  if (!isRecord(manifest)) {
    throw new Error(
      `${file}: the release file must be a ServiceRelease object`,
    );
  }
  const metadata = manifest["metadata"];
  const name = isRecord(metadata) ? metadata["name"] : undefined;
  if (typeof name !== "string" || name === "") {
    throw new Error(`${file}: metadata.name must name the service`);
  }
  const spec = manifest["spec"];
  const components = isRecord(spec) ? spec["components"] : undefined;
  if (!isRecord(components)) {
    throw new Error(`${file}: spec.components must name frontend, bff or both`);
  }
  const named = componentNames.filter((component) => component in components);
  if (named.length === 0) {
    throw new Error(`${file}: spec.components must name frontend, bff or both`);
  }
  const parsed: ServiceRelease["components"] = {};
  for (const component of named) {
    parsed[component] = parseComponent(component, components[component], file);
  }
  return { service: name, components: parsed };
}

export function attestationArtifact(
  reference: string,
  origin: string,
): Artifact {
  const match = /^([^/@\s]+)\/(.+)@(sha256:[0-9a-f]{64})$/.exec(reference);
  if (match === null) {
    throw new Error(
      `${origin}: the attestation reference must be <registry>/<repository>@sha256:<64 hex characters>`,
    );
  }
  const [, host = "", repository = "", digest = ""] = match;
  if (host !== ghcrHost) {
    throw new Error(
      `${origin}: the attestation reference must be on ${ghcrHost}, the copy reads GHCR only`,
    );
  }
  if (!repository.startsWith(`${ghcrOrganization}/`)) {
    throw new Error(
      `${origin}: the attestation reference must be under ${ghcrHost}/${ghcrOrganization}/`,
    );
  }
  return { repository, digest, origin };
}

function revertTargets(
  current: string,
  rejected: readonly string[],
  history: readonly ReleaseComponent[],
): ReleaseComponent[] {
  const seen = new Set<string>([current]);
  const older: ReleaseComponent[] = [];
  for (const entry of history) {
    if (!seen.has(entry.digest)) {
      seen.add(entry.digest);
      older.push(entry);
    }
  }
  return older
    .slice(0, revertTargetCount)
    .filter((entry) => !rejected.includes(entry.digest));
}

export function artifactsFor(
  current: readonly ServiceRelease[],
  historyOf: (service: string) => readonly ServiceRelease[],
): Artifact[] {
  const out: Artifact[] = [];
  const keys = new Set<string>();
  const add = (artifact: Artifact): void => {
    const key = `${artifact.repository}@${artifact.digest}`;
    if (!keys.has(key)) {
      keys.add(key);
      out.push(artifact);
    }
  };
  for (const release of current) {
    for (const name of componentNames) {
      const component = release.components[name];
      if (component === undefined) {
        continue;
      }
      const origin = `${release.service} ${name}`;
      add({
        repository: `${ghcrOrganization}/${release.service}/${name}`,
        digest: component.digest,
        origin,
      });
      add(attestationArtifact(component.attestation, `${origin} attestation`));
      const history = historyOf(release.service).flatMap((earlier) => {
        const entry = earlier.components[name];
        return entry === undefined ? [] : [entry];
      });
      for (const target of revertTargets(
        component.digest,
        component.rejected,
        history,
      )) {
        const targetOrigin = `${origin} revert target`;
        add({
          repository: `${ghcrOrganization}/${release.service}/${name}`,
          digest: target.digest,
          origin: targetOrigin,
        });
        add(
          attestationArtifact(
            target.attestation,
            `${targetOrigin} attestation`,
          ),
        );
      }
    }
  }
  return out;
}

export function derivedTags(digest: string): {
  signature: string;
  attestation: string;
} {
  if (!digestPattern.test(digest)) {
    throw new Error(`${digest} is not a sha256 digest`);
  }
  const hex = digest.slice("sha256:".length);
  return {
    signature: `sha256-${hex}.sig`,
    attestation: `sha256-${hex}.att`,
  };
}
