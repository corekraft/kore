import type { FlagsManifest } from "./flags-manifest.js";

export interface FlagState {
  flags: Record<string, boolean>;
}

export interface ParsedFlagState {
  state?: FlagState;
  failures: string[];
}

const TOP_KEY = "flags";

export function parseFlagState(
  text: string,
  manifest: FlagsManifest,
): ParsedFlagState {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    return {
      failures: [
        `flag state is not JSON-compatible YAML (${error.message}); write it in JSON syntax, which YAML accepts`,
      ],
    };
  }
  return validateState(value, manifest);
}

function validateState(
  value: unknown,
  manifest: FlagsManifest,
): ParsedFlagState {
  if (!isObject(value)) {
    return { failures: ['flag state must be an object with one key, "flags"'] };
  }
  const failures = Object.keys(value)
    .filter((key) => key !== TOP_KEY)
    .map(
      (key) =>
        `flag state: unknown key "${key}"; the only allowed key is ${TOP_KEY}`,
    );
  const flags = value[TOP_KEY];
  if (!isObject(flags)) {
    failures.push(
      "flag state: flags must be an object of flag name to true or false",
    );
    return { failures };
  }
  const declared = new Set(manifest.flags.map((flag) => flag.name));
  const prefix = `${manifest.service}.`;
  const states: Record<string, boolean> = {};
  for (const [name, state] of Object.entries(flags)) {
    if (!name.startsWith(prefix)) {
      failures.push(
        `flag ${name}: name must start with the service prefix "${prefix}"`,
      );
    } else if (!declared.has(name)) {
      failures.push(
        `flag ${name} is not declared in flags.yaml; declare it in the app's manifest before its state is set`,
      );
    }
    if (typeof state === "boolean") {
      states[name] = state;
    } else {
      failures.push(`flag ${name}: the state must be true or false`);
    }
  }
  if (failures.length > 0) {
    return { failures };
  }
  return { failures, state: { flags: states } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
