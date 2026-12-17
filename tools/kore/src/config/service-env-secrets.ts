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
  const prefix = `${String(organization)}/${String(service)}/`;
  return envSecrets.flatMap((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.key !== "string") {
      return [];
    }
    if (entry.key.startsWith(prefix) && entry.key.length > prefix.length) {
      return [];
    }
    return [
      `${file}: spec.envSecrets entry ${String(entry.env)}: the key ${JSON.stringify(entry.key)} must sit under the path of its own service, ${prefix}; rename the key to start with ${prefix}`,
    ];
  });
}
