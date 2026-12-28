import type { Environment } from "../config/index.js";

export const substrateSetupOwner =
  "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup";
export const substrateClosedOwner = "kore-no-bootstrap-owner";

export interface SubstrateSettings {
  storeWrites: boolean;
  bootstrapOwners: readonly string[];
  sandboxApi: boolean;
}

export type SubstrateCondition =
  | "no actor has a sign-in"
  | "no actor has the state suspended"
  | "no local snapshot waits for an upload";

export interface ClosedProof {
  owners: readonly string[];
  storeMountsClosedFile: boolean;
}

export interface SubstrateStartPorts {
  readSettings(): Promise<SubstrateSettings>;
  applySettings(settings: SubstrateSettings): Promise<void>;
  conditions: Record<SubstrateCondition, () => Promise<boolean>>;
  readClosedProof(): Promise<ClosedProof>;
  work(): Promise<void>;
  verify(): Promise<void>;
}

export type ClosePorts = Pick<
  SubstrateStartPorts,
  "applySettings" | "readClosedProof"
>;

export interface ProofClock {
  now(): number;
  sleep(milliseconds: number): Promise<void>;
}

export interface SubstrateStartInput {
  environment: Environment;
  needed: boolean;
  configuredSettings: SubstrateSettings;
  ports: SubstrateStartPorts;
  clock?: ProofClock | undefined;
}

const proofClock: ProofClock = {
  now: () => Date.now(),
  sleep: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
};
const closedProofWaitMilliseconds = 60_000;
const closedProofPollMilliseconds = 5_000;

const conditionOrder: readonly SubstrateCondition[] = [
  "no actor has a sign-in",
  "no actor has the state suspended",
  "no local snapshot waits for an upload",
];

export function substrateStartApplies(environment: Environment): boolean {
  return (
    environment.provider === "k3d" &&
    environment.k3d?.clusterName === "kore-local" &&
    environment.kubeContext === "k3d-kore-local"
  );
}

export async function startSubstrate(
  input: SubstrateStartInput,
): Promise<void> {
  const {
    environment,
    needed,
    configuredSettings,
    ports,
    clock = proofClock,
  } = input;
  if (!substrateStartApplies(environment)) {
    if (needed) {
      throw new Error(
        `Agent Substrate applies only to the k3d cluster kore-local, not to environment ${environment.name}. Nothing was opened. Run the start on kore-local, or without a setup and without a new sandbox image.`,
      );
    }
    return;
  }
  if (!needed) {
    await recoverOrProve(ports, configuredSettings, clock);
    return;
  }
  let sandboxApi = await proveClosedKeepingApi(ports, clock);
  const failures = await unmetConditions(ports);
  if (failures.length > 0) {
    throw conditionError(failures, sandboxApi);
  }
  if (sandboxApi) {
    await ports.applySettings(closedWith(false));
    sandboxApi = false;
  }
  const rechecked = await unmetConditions(ports);
  if (rechecked.length > 0) {
    throw conditionError(rechecked, sandboxApi);
  }
  const workFailure = await openForWork(ports);
  await closeAfterWork(ports, workFailure, clock);
  await ports.verify();
  await ports.applySettings(closedWith(configuredSettings.sandboxApi));
}

function conditionError(failures: string[], sandboxApi: boolean): Error {
  return new Error(
    `Agent Substrate on kore-local stays closed. These conditions are not true: ${failures.join("; ")}. Nothing was opened. The sandbox API is ${sandboxApi ? "on" : "off"}. Finish or stop the sign-ins and sandboxes, wait until no snapshot waits for an upload, then run kore platform up --environment local again.`,
  );
}

async function proveClosedKeepingApi(
  ports: SubstrateStartPorts,
  clock: ProofClock,
): Promise<boolean> {
  const live = await ports.readSettings();
  if (isClosed(live)) {
    await requireClosedProof(ports, clock);
    return live.sandboxApi;
  }
  await closeAndProve(ports, clock);
  return false;
}

async function closeAfterWork(
  ports: ClosePorts,
  workFailure: unknown,
  clock: ProofClock,
): Promise<void> {
  try {
    await closeAndProve(ports, clock);
  } catch (closeError) {
    if (workFailure === undefined) {
      throw closeError;
    }
    throw new Error(
      `${errorText(workFailure)} The close of Agent Substrate also failed: ${errorText(closeError)}. The sandbox API stays off. Run kore platform up --environment local again after the cause is fixed.`,
    );
  }
  if (workFailure !== undefined) {
    throw workFailure;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function recoverOrProve(
  ports: SubstrateStartPorts,
  configuredSettings: SubstrateSettings,
  clock: ProofClock,
): Promise<void> {
  const live = await ports.readSettings();
  const restored = closedWith(configuredSettings.sandboxApi);
  if (sameSettings(live, restored)) {
    await requireClosedProof(ports, clock);
    return;
  }
  if (sameSettings(live, closedWith(false))) {
    await requireClosedProof(ports, clock);
  } else {
    await closeAndProve(ports, clock);
  }
  await ports.applySettings(restored);
}

async function openForWork(ports: SubstrateStartPorts): Promise<unknown> {
  try {
    await ports.applySettings({
      storeWrites: true,
      bootstrapOwners: [substrateSetupOwner],
      sandboxApi: false,
    });
    await ports.work();
    return undefined;
  } catch (error) {
    return error;
  }
}

async function closeAndProve(
  ports: ClosePorts,
  clock: ProofClock = proofClock,
): Promise<void> {
  await ports.applySettings(closedWith(false));
  await requireClosedProof(ports, clock);
}

export async function closeWithSandboxApiOff(
  ports: ClosePorts,
  clock: ProofClock = proofClock,
): Promise<void> {
  await closeAndProve(ports, clock);
}

export async function closeKilledWindow(
  environment: Environment,
  ports: ClosePorts & Pick<SubstrateStartPorts, "readSettings">,
  clock: ProofClock = proofClock,
): Promise<void> {
  if (!substrateStartApplies(environment)) {
    return;
  }
  if (await windowIsClosed(ports)) {
    return;
  }
  await closeAndProve(ports, clock);
}

async function windowIsClosed(
  ports: ClosePorts & Pick<SubstrateStartPorts, "readSettings">,
): Promise<boolean> {
  const live = await ports.readSettings();
  if (!isClosed(live)) {
    return false;
  }
  try {
    return provesClosed(await ports.readClosedProof());
  } catch {
    return false;
  }
}

async function unmetConditions(ports: SubstrateStartPorts): Promise<string[]> {
  const failures: string[] = [];
  for (const condition of conditionOrder) {
    try {
      if (!(await ports.conditions[condition]())) {
        failures.push(`${condition} is not true`);
      }
    } catch (error) {
      failures.push(
        `${condition} could not be read: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return failures;
}

async function requireClosedProof(
  ports: ClosePorts,
  clock: ProofClock,
): Promise<void> {
  const deadline = clock.now() + closedProofWaitMilliseconds;
  let proof = await readProof(ports);
  while (!provesClosed(proof)) {
    if (clock.now() >= deadline) {
      await ports.applySettings(closedWith(false));
      throw new Error(
        `The close of Agent Substrate on kore-local is not proven within 60 seconds. ate-api-server must name only ${substrateClosedOwner}; it names ${JSON.stringify(proof.owners)}. The store pod must mount s3-closed.json; it mounts closed file ${proof.storeMountsClosedFile}. The sandbox API stays off. Run kore platform up --environment local again, and check the owners of ate-api-server before any other step.`,
      );
    }
    await clock.sleep(closedProofPollMilliseconds);
    proof = await readProof(ports);
  }
}

async function readProof(ports: ClosePorts): Promise<ClosedProof> {
  try {
    return await ports.readClosedProof();
  } catch (error) {
    await ports.applySettings(closedWith(false));
    throw error;
  }
}

function ownersAreClosed(owners: readonly string[]): boolean {
  return owners.length === 1 && owners[0] === substrateClosedOwner;
}

function isClosed(settings: SubstrateSettings): boolean {
  return !settings.storeWrites && ownersAreClosed(settings.bootstrapOwners);
}

function provesClosed(proof: ClosedProof): boolean {
  return ownersAreClosed(proof.owners) && proof.storeMountsClosedFile;
}

function closedWith(sandboxApi: boolean): SubstrateSettings {
  return {
    storeWrites: false,
    bootstrapOwners: [substrateClosedOwner],
    sandboxApi,
  };
}

function sameSettings(a: SubstrateSettings, b: SubstrateSettings): boolean {
  return (
    a.storeWrites === b.storeWrites &&
    a.sandboxApi === b.sandboxApi &&
    a.bootstrapOwners.length === b.bootstrapOwners.length &&
    a.bootstrapOwners.every(
      (owner, index) => owner === b.bootstrapOwners[index],
    )
  );
}
