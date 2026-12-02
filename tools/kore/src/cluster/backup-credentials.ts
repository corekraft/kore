import type { S3Credentials } from "./backup-s3.js";

export const ACCESS_KEY_ID = "AWS_ACCESS_KEY_ID";
export const SECRET_ACCESS_KEY = "AWS_SECRET_ACCESS_KEY";

export interface CredentialDocument {
  namespace: string | undefined;
  credentials: S3Credentials;
}

function stringKey(
  data: Record<string, unknown> | undefined,
  key: string,
  path: string,
): string {
  const value = data?.[key];
  if (typeof value !== "string" || value === "") {
    throw new Error(
      `${path} has no stringData.${key}; set that key with sops, then rerun`,
    );
  }
  return value;
}

export function credentialFromDocument(
  text: string,
  name: string,
  path: string,
): CredentialDocument {
  const document = (JSON.parse(text) ?? {}) as {
    kind?: unknown;
    metadata?: { name?: unknown; namespace?: unknown };
    stringData?: Record<string, unknown>;
  };
  if (document.kind !== "Secret" || document.metadata?.name !== name) {
    throw new Error(
      `${path} is not a Secret named ${name}; set kind and metadata.name with sops, then rerun`,
    );
  }
  const namespace =
    typeof document.metadata.namespace === "string"
      ? document.metadata.namespace
      : undefined;
  return {
    namespace,
    credentials: {
      accessKeyId: stringKey(document.stringData, ACCESS_KEY_ID, path),
      secretAccessKey: stringKey(document.stringData, SECRET_ACCESS_KEY, path),
    },
  };
}
