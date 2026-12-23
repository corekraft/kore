import type { ServicePath } from "./backup-layout.js";

export interface OwnTarget {
  bucket: string;
  credentialSecret: string;
  servicePath: ServicePath;
}

const ownTargetFields = ["bucket", "credentialSecret", "servicePath"] as const;

function fieldOf(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, name)
    : undefined;
}

function servicePathOf(value: unknown, index: number): ServicePath {
  const part = (name: keyof ServicePath): string => {
    const text = fieldOf(value, name);
    if (typeof text !== "string" || text === "") {
      throw new Error(
        `--databases entry ${index} has a servicePath with no ${name}: set organization, suborganization and service`,
      );
    }
    return text;
  };
  return {
    organization: part("organization"),
    suborganization: part("suborganization"),
    service: part("service"),
  };
}

export function ownTargetOf(
  entry: unknown,
  index: number,
): OwnTarget | undefined {
  if (ownTargetFields.every((name) => fieldOf(entry, name) === undefined)) {
    return undefined;
  }
  const missing = (name: (typeof ownTargetFields)[number]): Error =>
    new Error(
      `--databases entry ${index} has its own target with no ${name}: set bucket, credentialSecret and servicePath together, or remove all three to use the shared bucket`,
    );
  const text = (name: "bucket" | "credentialSecret"): string => {
    const value = fieldOf(entry, name);
    if (typeof value !== "string" || value === "") {
      throw missing(name);
    }
    return value;
  };
  const path = fieldOf(entry, "servicePath");
  const own = {
    bucket: text("bucket"),
    credentialSecret: text("credentialSecret"),
  };
  if (path === undefined) {
    throw missing("servicePath");
  }
  return { ...own, servicePath: servicePathOf(path, index) };
}
