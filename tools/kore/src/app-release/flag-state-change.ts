import { featureEnabled, type Environment } from "../config/index.js";

const stateChangeQueueFlag = "app-delivery-queue";
const topKey = "flags";

export interface FlagStateChange {
  service: string;
  oldState: string;
  newState: string;
}

export type FlagStateDecision =
  { action: "allowed"; reason: string } | { action: "refused"; reason: string };

type Flags = Record<string, boolean>;
type StateReading = { flags: Flags } | { failures: string[] };

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function refuse(reason: string): FlagStateDecision {
  return { action: "refused", reason };
}

export function checkFlagStateChange(
  environment: Pick<Environment, "features">,
  change: FlagStateChange,
): FlagStateDecision {
  if (!featureEnabled(environment, stateChangeQueueFlag)) {
    return refuse(
      `the flag state change of ${change.service} was refused, because the flag ${stateChangeQueueFlag} is off. To fix: ${stateChangeQueueFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    );
  }

  const next = readState(change.newState, change.service);
  if (!("flags" in next)) {
    return refuse(
      `the flag state of ${change.service} is not valid: ${next.failures.join("; ")}. To fix: write each flag as ${change.service}.<name> with true or false, under the one key "flags", in JSON syntax.`,
    );
  }
  const previous = readState(change.oldState, change.service);
  const previousFlags = "flags" in previous ? previous.flags : {};
  const turnedOn = Object.keys(next.flags).filter(
    (name) => next.flags[name] === true && previousFlags[name] !== true,
  );
  if (turnedOn.length === 0) {
    return {
      action: "allowed",
      reason: `no flag of ${change.service} turns on, so no flags manifest is read.`,
    };
  }
  return refuse(
    `${turnedOn.join(", ")} would turn on for ${change.service}, and the manifest check that admits a turn-on comes in the next change, so every turn-on is refused until it lands. To fix: wait for that change to merge, then change the flag state again. Turn-offs and removals pass now.`,
  );
}

function readState(text: string, service: string): StateReading {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      failures: [
        `the state is not JSON (${describe(error)}); write it in JSON syntax, which YAML accepts`,
      ],
    };
  }
  if (!isObject(value)) {
    return {
      failures: [`the state must be an object with one key, "${topKey}"`],
    };
  }
  const failures = Object.keys(value)
    .filter((key) => key !== topKey)
    .map((key) => `unknown key "${key}"; the only allowed key is ${topKey}`);
  const flags = value[topKey];
  if (!isObject(flags)) {
    return {
      failures: [
        ...failures,
        `${topKey} must be an object of flag name to true or false`,
      ],
    };
  }
  const prefix = `${service}.`;
  const result: Flags = {};
  for (const [name, state] of Object.entries(flags)) {
    if (!name.startsWith(prefix)) {
      failures.push(
        `flag ${name}: name must start with the service prefix "${prefix}"`,
      );
    }
    if (typeof state === "boolean") {
      result[name] = state;
    } else {
      failures.push(`flag ${name}: the state must be true or false`);
    }
  }
  return failures.length > 0 ? { failures } : { flags: result };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
