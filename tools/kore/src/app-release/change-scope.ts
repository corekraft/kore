import { featureEnabled, type Environment } from "../config/index.js";

const changeScopeQueueFlag = "app-delivery-queue";
const digestKeys = ["digest", "attestation"] as const;

export type ChangeKind = "bump" | "flag-state";

export interface ChangedFile {
  path: string;
  before: string | null;
  after: string | null;
}

export type ChangeScopeResult =
  { verdict: "pass" } | { verdict: "refuse"; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAppFile(directory: string, suffix: string, path: string): boolean {
  if (!path.startsWith(directory) || !path.endsWith(suffix)) {
    return false;
  }
  const app = path.slice(directory.length, path.length - suffix.length);
  return app.length > 0 && !app.includes("/");
}

function flagStateDirectory(environment: string): string {
  return `infra/environments/${environment}/flags/`;
}

function releaseDirectory(environment: string): string {
  return `infra/environments/${environment}/services/`;
}

function digestFields(text: string | null): Map<string, string> | null {
  if (text === null) {
    return new Map();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const spec = isRecord(parsed) && isRecord(parsed.spec) ? parsed.spec : {};
  const components = isRecord(spec.components) ? spec.components : {};
  const fields = new Map<string, string>();
  for (const [name, component] of Object.entries(components)) {
    if (!isRecord(component)) {
      continue;
    }
    for (const key of digestKeys) {
      const value = component[key];
      if (typeof value === "string") {
        fields.set(`spec.components.${name}.${key}`, value);
      }
    }
    if (Array.isArray(component.rejected)) {
      fields.set(
        `spec.components.${name}.rejected`,
        JSON.stringify(component.rejected),
      );
    }
  }
  return fields;
}

function movedFields(
  before: Map<string, string>,
  after: Map<string, string>,
): string[] {
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names]
    .filter((name) => before.get(name) !== after.get(name))
    .sort();
}

function outsideRefusal(environment: string, path: string): string {
  return `${path} is outside the flag state files and the release files of ${environment}, so the change is refused. To fix: take ${path} out of this pull request. A flag-state pull request changes infra/environments/${environment}/flags/<app>.json only, and a bump changes infra/environments/${environment}/services/<service>.release.json only.`;
}

function releaseRefusals(environment: string, file: ChangedFile): string[] {
  const before = digestFields(file.before);
  const after = digestFields(file.after);
  if (before === null || after === null) {
    return [
      `${file.path} cannot be read as a ServiceRelease JSON file, so its digests cannot be compared. To fix: make ${file.path} valid JSON that infra/catalog/schemas/service-release.schema.json accepts.`,
    ];
  }
  const moved = movedFields(before, after);
  if (moved.length > 0) {
    return [
      `${file.path} changes ${moved.join(", ")}, a digest in a release file. A flag-state pull request must not change a digest. To fix: restore ${moved.join(", ")} in ${file.path}; a digest moves only in a bump pull request.`,
    ];
  }
  return [
    `${file.path} is a release file. A flag-state pull request may change only the flag state files of ${environment}. To fix: take ${file.path} out of this pull request; a release file changes in a bump pull request.`,
  ];
}

function fileRefusals(
  environment: string,
  kind: ChangeKind,
  file: ChangedFile,
): string[] {
  const flagState = isAppFile(
    flagStateDirectory(environment),
    ".json",
    file.path,
  );
  const release = isAppFile(
    releaseDirectory(environment),
    ".release.json",
    file.path,
  );
  if (!flagState && !release) {
    return [outsideRefusal(environment, file.path)];
  }
  if (kind === "bump") {
    return flagState
      ? [
          `${file.path} is a flag state file. A bump pull request must not change a flag state file. To fix: take ${file.path} out of this pull request; a flag state change goes in its own pull request.`,
        ]
      : [];
  }
  return flagState ? [] : releaseRefusals(environment, file);
}

export function checkChangeScope(
  environment: Pick<Environment, "name" | "features">,
  kind: ChangeKind,
  files: readonly ChangedFile[],
): ChangeScopeResult {
  if (!featureEnabled(environment, changeScopeQueueFlag)) {
    return {
      verdict: "refuse",
      reason: `the change scope check refused the ${kind} change, because the flag ${changeScopeQueueFlag} is off. To fix: ${changeScopeQueueFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    };
  }
  if (kind !== "bump" && kind !== "flag-state") {
    return {
      verdict: "refuse",
      reason: `the change scope check does not know the change kind ${String(kind)}. To fix: pass bump or flag-state as the kind of the pull request.`,
    };
  }
  const refusals = files.flatMap((file) =>
    fileRefusals(environment.name, kind, file),
  );
  return refusals.length === 0
    ? { verdict: "pass" }
    : { verdict: "refuse", reason: refusals.join(" ") };
}
