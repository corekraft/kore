import { existsSync, readFileSync } from "node:fs";
import { absolute, type Repository } from "../config/index.js";

const serviceRelease = "kore-agent-runtime";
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
  checkFlagFile(file, readFileSync(path, "utf8"));
  return [path];
}

function checkFlagFile(file: string, text: string): void {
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

function refuse(file: string, problem: string): never {
  throw new Error(`${file} ${problem}. To fix: ${expectedShape}.`);
}
