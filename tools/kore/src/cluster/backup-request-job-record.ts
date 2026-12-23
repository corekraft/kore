import { createHash } from "node:crypto";

export const specDigestAnnotation = "kore.dev/created-spec-sha256";

const serverDefaultKeys = new Set(["defaultMode", "expirationSeconds"]);
const containerKeys = [
  "name",
  "image",
  "command",
  "args",
  "env",
  "volumeMounts",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (!isRecord(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => !serverDefaultKeys.has(key))
      .sort()
      .map((key) => [key, canonical(value[key])]),
  );
}

function containerRecord(container: unknown): Record<string, unknown> {
  return Object.fromEntries(
    containerKeys.map((key) => [
      key,
      isRecord(container) ? container[key] : undefined,
    ]),
  );
}

export function specDigest(jobSpec: unknown): string {
  const template = isRecord(jobSpec) ? jobSpec.template : undefined;
  const pod =
    isRecord(template) && isRecord(template.spec) ? template.spec : {};
  const record = canonical({
    serviceAccountName: pod.serviceAccountName,
    containers: listOf(pod.containers).map(containerRecord),
    initContainers: listOf(pod.initContainers).map(containerRecord),
    volumes: listOf(pod.volumes),
  });
  return createHash("sha256").update(JSON.stringify(record)).digest("hex");
}
