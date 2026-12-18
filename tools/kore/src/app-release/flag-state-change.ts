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

export interface ReleaseFile {
  spec: { components: Record<string, { digest: string }> };
}

export interface VerifiedFlagsManifest {
  service: string;
  flags: { name: string }[];
}

export interface ReleaseFilePort {
  read(service: string): Promise<ReleaseFile | undefined>;
}

export interface VerifiedManifestPort {
  read(digest: string): Promise<VerifiedFlagsManifest>;
}

export interface FlagStatePorts {
  releaseFile: ReleaseFilePort;
  verifiedManifest: VerifiedManifestPort;
  parseFlagState(
    text: string,
    manifest: VerifiedFlagsManifest,
  ): { state?: object; failures: string[] };
}

type Flags = Record<string, boolean>;
type StateReading = { flags: Flags } | { failures: string[] };

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function refuse(reason: string): FlagStateDecision {
  return { action: "refused", reason };
}

export async function checkFlagStateChange(
  environment: Pick<Environment, "features">,
  change: FlagStateChange,
  ports: FlagStatePorts,
): Promise<FlagStateDecision> {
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
  return admitTurnOn(change, turnedOn, ports);
}

async function admitTurnOn(
  change: FlagStateChange,
  turnedOn: string[],
  ports: FlagStatePorts,
): Promise<FlagStateDecision> {
  const { service } = change;
  const names = turnedOn.join(", ");

  let release: ReleaseFile | undefined;
  try {
    release = await ports.releaseFile.read(service);
  } catch (error) {
    return refuse(
      `the release file of ${service} could not be read (${describe(error)}), so ${names} cannot be checked against its manifest. To fix: make the release file of ${service} readable, then change the flag state again.`,
    );
  }
  const verified: { component: string; manifest: VerifiedFlagsManifest }[] = [];
  for (const [component, { digest }] of Object.entries(
    release?.spec.components ?? {},
  )) {
    try {
      verified.push({
        component,
        manifest: await ports.verifiedManifest.read(digest),
      });
    } catch (error) {
      return refuse(
        `the flags manifest attestation of component ${component} (digest ${digest}) does not verify or cannot be read (${describe(error)}), so ${names} cannot be checked. To fix: attest the ${component} digest with its flags manifest through the platform's app images workflow, then change the flag state again.`,
      );
    }
  }

  const [reference] = verified;
  if (reference === undefined) {
    return refuse(
      `the release file of ${service} is absent or names no component, so ${names} cannot be checked against its manifest. To fix: publish ${service} through the app release pipeline with its components, then change the flag state again.`,
    );
  }
  const mismatch = manifestMismatch(verified, reference, service, names);
  if (mismatch !== undefined) {
    return mismatch;
  }

  const parsed = ports.parseFlagState(change.newState, reference.manifest);
  if (parsed.failures.length > 0 || parsed.state === undefined) {
    return refuse(
      `the flag state of ${service} does not parse against its verified manifest: ${parsed.failures.join("; ") || "the parser returned no state"}. To fix: correct each failure named above, such as by declaring the flag in the ${service} manifest, then change the flag state again.`,
    );
  }
  return {
    action: "allowed",
    reason: `${names} turns on for ${service}: every component's verified flags manifest names ${service} and declares the same flags, and the state parses against it.`,
  };
}

function manifestMismatch(
  verified: { component: string; manifest: VerifiedFlagsManifest }[],
  reference: { component: string; manifest: VerifiedFlagsManifest },
  service: string,
  names: string,
): FlagStateDecision | undefined {
  for (const entry of verified) {
    if (entry.manifest.service !== service) {
      return refuse(
        `the flags manifest of component ${entry.component} names the service ${entry.manifest.service}, not ${service}, so ${names} cannot be checked. To fix: attest a flags manifest of ${service} for the ${entry.component} digest, then change the flag state again.`,
      );
    }
  }
  const expected = flagNames(reference.manifest);
  for (const entry of verified) {
    const declared = flagNames(entry.manifest);
    if (JSON.stringify(declared) !== JSON.stringify(expected)) {
      return refuse(
        `component ${entry.component} declares ${listOf(declared)}, but component ${reference.component} declares ${listOf(expected)}, so ${names} cannot be checked against one list. To fix: make the flags manifest of every component of ${service} declare the same flags, then change the flag state again.`,
      );
    }
  }
  return undefined;
}

function flagNames(manifest: VerifiedFlagsManifest): string[] {
  return manifest.flags.map((flag) => flag.name).sort();
}

function listOf(names: string[]): string {
  return names.length > 0 ? names.join(", ") : "no flag";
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
