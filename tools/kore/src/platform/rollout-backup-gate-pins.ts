export type ChangeSource =
  "cloudnative-pg" | "postgresql-composition" | "openbao" | "k3s";

const changeSources: readonly ChangeSource[] = [
  "cloudnative-pg",
  "postgresql-composition",
  "openbao",
  "k3s",
];

export interface ReleaseFiles {
  platformChartsLock: string | undefined;
  catalogVersions: string | undefined;
  openbaoValues: string | undefined;
  openbaoMirrorValues: string | undefined;
  k3sDefaults: string | undefined;
}

export type ReleasePins = Record<ChangeSource, string | undefined>;

function parseJson(text: string | undefined): unknown {
  if (text === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function member(node: unknown, key: string): unknown {
  if (typeof node !== "object" || node === null) {
    return undefined;
  }
  return new Map(Object.entries(node)).get(key);
}

function pick(document: unknown, path: readonly string[]): string | undefined {
  const value = path.reduce<unknown>(member, document);
  return typeof value === "string" ? value : undefined;
}

export function releasePins(files: ReleaseFiles): ReleasePins {
  const lock = parseJson(files.platformChartsLock);
  const versions = parseJson(files.catalogVersions);
  const chart = pick(versions, ["components", "openbao"]);
  const image = pick(versions, ["images", "openbao"]);
  const values = pick(parseJson(files.openbaoValues), [
    "server",
    "image",
    "tag",
  ]);
  const mirror = pick(parseJson(files.openbaoMirrorValues), [
    "server",
    "image",
    "tag",
  ]);
  const k3sMatch =
    files.k3sDefaults === undefined
      ? undefined
      : /^k3s_version:\s*(\S+)\s*$/m.exec(files.k3sDefaults);
  return {
    "cloudnative-pg": pick(versions, ["components", "cloudnative-pg"]),
    "postgresql-composition": pick(lock, [
      "entries",
      "kore-postgresql-api",
      "version",
    ]),
    openbao:
      chart === undefined ||
      image === undefined ||
      values === undefined ||
      mirror === undefined
        ? undefined
        : JSON.stringify([chart, image, values, mirror]),
    k3s: k3sMatch?.[1],
  };
}

export function changedSources(
  before: ReleasePins | undefined,
  after: ReleasePins,
): ChangeSource[] {
  return changeSources.filter((source) => {
    const was = before?.[source];
    const now = after[source];
    return was === undefined || now === undefined || was !== now;
  });
}
