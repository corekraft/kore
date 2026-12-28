import type { FileSystem, Runner } from "../runtime/index.js";

export const PLATFORM_ENVIRONMENT = "kore-nonprod";

const COMMIT = /^[0-9a-f]{40}$/u;
const COMPONENTS = "infra/catalog/components.yaml";
const ENVIRONMENT = "infra/environments/nonprod/environment.yaml";
const WORKLOAD = /^(?:deployment|statefulset|daemonset)\//u;
const LEFT_OUT = "The platform services are left out, because";
const OTHERS = "The other services are not affected.";
const NOT_A_COMMIT = `${LEFT_OUT} --platform-commit does not hold a full 40 character commit of lowercase hex. Pass the full commit that kore-nonprod runs, then run the command again. ${OTHERS}`;

export interface PlatformService {
  name: string;
  label: string;
  offFlag: string | undefined;
}

export interface PlatformSource {
  commit: string | undefined;
  runner: Runner;
  fs: FileSystem;
}

export type PlatformRead =
  | { ok: true; commit: string; services: PlatformService[] }
  | { ok: false; notice?: string };

type Entry = Readonly<Record<string, unknown>>;
type RecordRead<T> = { ok: true; value: T } | { ok: false; notice: string };

export function commitLineOf(commit: string, observedAt: string): string {
  return `Platform as declared at commit ${commit.slice(0, 8)}, read ${observedAt.slice(5, 10)} ${observedAt.slice(11, 16)}Z`;
}

export async function platformServicesOf(
  source: PlatformSource | undefined,
  root: string,
): Promise<PlatformRead> {
  const commit = source?.commit;
  if (source === undefined || commit === undefined || commit === "") {
    return { ok: false };
  }
  if (!COMMIT.test(commit)) {
    return { ok: false, notice: NOT_A_COMMIT };
  }
  const components = await recordOf(
    source.runner,
    root,
    commit,
    COMPONENTS,
    componentsOf,
  );
  if (!components.ok) {
    return components;
  }
  const environment = await recordOf(
    source.runner,
    root,
    commit,
    ENVIRONMENT,
    featuresOf,
  );
  if (!environment.ok) {
    return environment;
  }
  const names = await displayNamesOf(source.fs, root);
  return {
    ok: true,
    commit,
    services: servicesOf(components.value, environment.value, names),
  };
}

async function recordOf<T>(
  runner: Runner,
  root: string,
  commit: string,
  path: string,
  shapeOf: (value: unknown) => T | undefined,
): Promise<RecordRead<T>> {
  const shown = await runner.run("git", ["show", `${commit}:${path}`], {
    cwd: root,
  });
  if (shown.code !== 0) {
    return {
      ok: false,
      notice: `${LEFT_OUT} the records of commit ${commit} cannot be read: git could not read ${path} at that commit: ${gitMessageOf(shown.stderr)}. Fetch the commit with git fetch --depth=1 origin ${commit}, then run the command again. ${OTHERS}`,
    };
  }
  const shaped = shapeOf(parsedOf(shown.stdout));
  if (shaped === undefined) {
    return {
      ok: false,
      notice: `${LEFT_OUT} the records of commit ${commit} cannot be read: ${path} is not a JSON record with the list it needs. Pass a commit whose record is valid, then run the command again. ${OTHERS}`,
    };
  }
  return { ok: true, value: shaped };
}

async function displayNamesOf(
  fs: FileSystem,
  root: string,
): Promise<Map<string, string>> {
  let text: string;
  try {
    text = await fs.readFile(`${root}/${COMPONENTS}`);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return new Map();
    }
    throw error;
  }
  const names = new Map<string, string>();
  const value = parsedOf(text);
  if (!isRecord(value) || !Array.isArray(value.components)) {
    return names;
  }
  for (const component of value.components) {
    if (
      isRecord(component) &&
      typeof component.name === "string" &&
      typeof component.displayName === "string" &&
      component.displayName !== ""
    ) {
      names.set(component.name, component.displayName);
    }
  }
  return names;
}

function gitMessageOf(stderr: string): string {
  const message = stderr.trim();
  return message === "" ? "git gave no message" : message;
}

function parsedOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Entry {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function componentsOf(value: unknown): unknown[] | undefined {
  if (isRecord(value) && Array.isArray(value.components)) {
    return value.components;
  }
  return undefined;
}

function featuresOf(value: unknown): Entry | undefined {
  if (isRecord(value) && isRecord(value.features)) {
    return value.features;
  }
  return undefined;
}

function servicesOf(
  components: readonly unknown[],
  features: Entry,
  names: ReadonlyMap<string, string>,
): PlatformService[] {
  return components.flatMap((component) => {
    if (
      !isRecord(component) ||
      typeof component.name !== "string" ||
      !runsWorkload(component.readiness)
    ) {
      return [];
    }
    const displayName = names.get(component.name);
    return [
      {
        name: component.name,
        label:
          displayName === undefined
            ? component.name
            : `${displayName} · ${component.name}`,
        offFlag: offFlagOf(component, features),
      },
    ];
  });
}

function runsWorkload(readiness: unknown): boolean {
  return (
    Array.isArray(readiness) &&
    readiness.some((entry) => typeof entry === "string" && WORKLOAD.test(entry))
  );
}

function offFlagOf(component: Entry, features: Entry): string | undefined {
  const flag = component.featureFlag;
  if (typeof flag !== "string" || flag === "") {
    return undefined;
  }
  return features[flag] === true ? undefined : flag;
}
