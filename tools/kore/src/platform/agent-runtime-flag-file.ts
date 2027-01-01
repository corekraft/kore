import { existsSync, readFileSync } from "node:fs";
import { absolute, type Repository } from "../config/index.js";

const serviceRelease = "kore-agent-runtime";
const manifestFile = "apps/agent-runtime/flags.yaml";
const expectedShape =
  'write the file as {"flags": {"<name>": true|false}} and nothing else';

export function flagFileValues(
  repository: Repository,
  release: string,
): string[] {
  if (release !== serviceRelease) {
    return [];
  }
  const file = `infra/environments/${repository.environment.name}/flags/agent-runtime.json`;
  const path = absolute(repository, file);
  if (!existsSync(path)) {
    return [];
  }
  checkFlagFile(
    file,
    readFileSync(path, "utf8"),
    declaredFlagNames(repository),
  );
  return [path];
}

function declaredFlagNames(repository: Repository): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      readFileSync(absolute(repository, manifestFile), "utf8"),
    );
  } catch (error) {
    throw new Error(
      `${manifestFile} cannot be read as the flag manifest of agent-runtime (${String(error)}). To fix: restore ${manifestFile} in this checkout.`,
    );
  }
  const flags =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as { flags?: unknown }).flags
      : undefined;
  if (!Array.isArray(flags)) {
    throw new Error(
      `${manifestFile} has no "flags" list. To fix: restore the "flags" list in ${manifestFile}.`,
    );
  }
  return flags.flatMap((entry: unknown, index) => {
    const name =
      typeof entry === "object" && entry !== null && !Array.isArray(entry)
        ? (entry as { name?: unknown }).name
        : undefined;
    if (typeof name !== "string") {
      throw new Error(
        `${manifestFile} has no string "name" at flags[${index}]. To fix: give the entry a name in ${manifestFile}.`,
      );
    }
    return [name];
  });
}

function checkFlagFile(file: string, text: string, declared: string[]): void {
  const parsed = parseFlagFile(file, text);
  const flags = parsed.flags;
  if (typeof flags !== "object" || flags === null || Array.isArray(flags)) {
    refuse(file, 'has no "flags" object');
  }
  const stray = Object.keys(parsed).find((key) => key !== "flags");
  if (stray !== undefined) {
    refuse(file, `has the key "${stray}" beside "flags"`);
  }
  for (const [name, value] of Object.entries(flags)) {
    if (typeof value !== "boolean") {
      refuse(
        file,
        `sets ${name} to ${JSON.stringify(value)}, which is not true or false`,
      );
    }
    if (!declared.includes(name)) {
      refuse(
        file,
        `names ${name}, which ${manifestFile} does not declare`,
        `correct the name in ${file} to one that ${manifestFile} declares, or declare ${name} in ${manifestFile}`,
      );
    }
  }
}

function parseFlagFile(file: string, text: string): { flags?: unknown } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    refuse(file, `is not JSON (${String(error)})`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    refuse(file, "is not one JSON object");
  }
  return parsed as { flags?: unknown };
}

function refuse(file: string, problem: string, fix = expectedShape): never {
  throw new Error(`${file} ${problem}. To fix: ${fix}.`);
}
