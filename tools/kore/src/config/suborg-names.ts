import { featureEnabled, suborgSecretStoreFlag } from "./features.js";
import type { Environment } from "./types.js";

const extraReservedNames = [
  "default",
  "internal",
  "www",
  "reference",
  "platform",
  "platform-configuration",
];
const reservedPrefixes = ["kube-", "kore-"];

export function reservedSuborgNames(
  catalogNamespaces: readonly string[],
): ReadonlySet<string> {
  return new Set([...catalogNamespaces, ...extraReservedNames]);
}

export function reservedNameErrors(
  name: string,
  path: string,
  reserved: ReadonlySet<string>,
): string[] {
  const prefix = reservedPrefixes.find((candidate) =>
    name.startsWith(candidate),
  );
  if (prefix !== undefined) {
    return [
      `${path}.metadata.name: must not start with kube- or kore-, the reserved prefixes; rename it, for example "${name.slice(prefix.length)}"`,
    ];
  }
  if (reserved.has(name)) {
    return [
      `${path}.metadata.name: "${name}" is a reserved name: it is a platform namespace, an Argo CD project the platform owns, default, internal, www or reference; choose another name, for example "${name}-team"`,
    ];
  }
  return [];
}

export const suborgDefaultZone = (name: string, domain: string): string =>
  `${name}.${domain}`;

export const suborgSourceNamespace = (name: string): string =>
  `kore-suborg-${name}`;

export const maxSecretStoreSuborgName = 63 - "kore-suborg-".length;

export function secretStoreNameErrors(name: string, path: string): string[] {
  if (name.length <= maxSecretStoreSuborgName) {
    return [];
  }
  return [
    `${path}.metadata.name: "${name}" is ${name.length} characters, too long for its source namespace ${suborgSourceNamespace(name)} while suborg-secret-store is on: a namespace name is at most 63 characters, so a suborg name is at most ${maxSecretStoreSuborgName} with that flag; choose a shorter name, for example "${name.slice(0, maxSecretStoreSuborgName)}", or turn suborg-secret-store off`,
  ];
}

export const suborgSecretStoreOn = (
  environment: Pick<Environment, "features">,
): boolean => featureEnabled(environment, suborgSecretStoreFlag);
