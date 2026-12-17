const serviceSecretsFieldFlag = "service-secrets-field";

export function serviceSecretsFieldOn(
  features: Record<string, boolean> | undefined,
): boolean {
  return features?.[serviceSecretsFieldFlag] === true;
}

export interface ServiceEnvSecretInput {
  file: string;
  manifest: unknown;
  secretsFieldOn: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isName = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

export function staysUnder(key: string, prefix: string): boolean {
  if (!key.startsWith(prefix)) {
    return false;
  }
  return key
    .slice(prefix.length)
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

export function serviceEnvSecretErrors(input: ServiceEnvSecretInput): string[] {
  const { file, manifest, secretsFieldOn } = input;
  if (!secretsFieldOn) {
    return [];
  }
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  const envSecrets = isRecord(spec) ? spec.envSecrets : undefined;
  if (!Array.isArray(envSecrets)) {
    return [];
  }
  const organization = isRecord(spec) ? spec.organization : undefined;
  const service =
    isRecord(manifest) && isRecord(manifest.metadata)
      ? manifest.metadata.name
      : undefined;
  const missing = [
    ...(isName(organization)
      ? []
      : [
          `${file}: spec.envSecrets cannot be checked: spec.organization is missing or empty. Set spec.organization to the organization that owns this Service.`,
        ]),
    ...(isName(service)
      ? []
      : [
          `${file}: spec.envSecrets cannot be checked: metadata.name is missing or empty. Set metadata.name to the name of this Service.`,
        ]),
  ];
  if (missing.length > 0) {
    return missing;
  }
  const prefix = `${String(organization)}/${String(service)}/`;
  return envSecrets.flatMap((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.key !== "string") {
      return [];
    }
    if (staysUnder(entry.key, prefix)) {
      return [];
    }
    return [
      `${file}: spec.envSecrets entry ${String(entry.env)}: the key ${JSON.stringify(entry.key)} must sit under the path of its own service, ${prefix}, and name a secret below it with no empty, "." or ".." part; rename the key to start with ${prefix} and drop any such part`,
    ];
  });
}
