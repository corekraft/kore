import type {
  ActivationVerdict,
  ActivationWindow,
} from "./activation-verdict-types.js";
import type { AppRelease } from "./app-flag-release.js";
import { renderFlagState, type FlagState } from "./app-flag-state.js";
import type { AppWindowInput } from "./app-window-writer.js";
import type { AppFlagWindows } from "./app-windows.js";
import { FlagError } from "./overlay.js";

export interface AppFlagRequest {
  app: string;
  flag: string;
  environment: string;
}

export interface ActivationReading {
  window: ActivationWindow;
  start: Date;
  end: Date;
  digest: string;
  commit: string;
  series: { name: string; value: string }[];
}

export interface ActivationPorts {
  appDeliveryOn: (environment: string) => Promise<boolean>;
  readState: (environment: string, app: string) => Promise<FlagState>;
  readRelease: (app: string) => Promise<AppRelease>;
  readWindow: (request: AppFlagRequest) => Promise<ActivationReading>;
  verdict: (window: ActivationWindow) => ActivationVerdict;
  windows: AppFlagWindows;
  recordOutcome: (input: AppWindowInput) => Promise<string>;
  writeState: (path: string, text: string) => Promise<void>;
  activationRecorded: (flag: string, environment: string) => Promise<boolean>;
  recordActivation: (flag: string, environment: string) => Promise<void>;
}

export interface FlagProof {
  environment: string;
  path: string;
}

export interface ActivationResult {
  flag: string;
  environment: string;
  path: string;
  proof: FlagProof;
  changed: boolean;
}

export async function activateAppFlag(
  ports: ActivationPorts,
  request: AppFlagRequest,
  proofEnvironments: readonly string[],
): Promise<ActivationResult> {
  const { app, flag, environment } = request;
  if (!(await ports.appDeliveryOn(environment))) {
    throw new FlagError(
      `app-delivery is off in ${environment}, so no app flag turns on there. Turn app-delivery on in its environment overlay, then rerun.`,
    );
  }
  const state = await ports.readState(environment, app);
  if (!(flag in state.flags)) {
    throw new FlagError(
      `${flag} is not declared in ${state.path}; declare it there as false, then rerun. A platform flag turns on only through harness flag activate.`,
    );
  }
  const release = await ports.readRelease(app);
  const reading = await readWindowOrRefuse(ports, request);
  const verdict = ports.verdict(reading.window);
  if (verdict.verdict !== "confirmed") {
    throw new FlagError(
      `${flag} stays off in ${environment}: the window is ${verdict.verdict}, because ${verdict.cause}. Nothing is recorded.`,
    );
  }
  if (reading.digest !== release.digest) {
    throw new FlagError(
      `${flag} stays off: the window measured ${reading.digest}, but ${release.path} sets the current digest to ${release.digest}. Measure the current digest, then rerun.`,
    );
  }
  const proof = await flagProof(
    ports.windows,
    flag,
    reading.digest,
    proofEnvironments,
  );
  if (proof === undefined) {
    throw new FlagError(
      `${flag} stays off: no flag proof for ${flag} at ${reading.digest} in ${proofEnvironments.join(" or ")}. Prove the flag at this digest, then rerun.`,
    );
  }
  const path = await ports.recordOutcome({
    result: verdict.verdict,
    app,
    flag,
    environment,
    digest: reading.digest,
    commit: reading.commit,
    window: { start: reading.start, end: reading.end },
    evidence: verdict.evidence.set,
    evidenceSet: verdict.evidence.signals,
    series: reading.series,
    summary: verdict.cause,
  });
  const changed = state.flags[flag] !== true;
  if (changed) {
    await ports.writeState(
      state.path,
      renderFlagState({ ...state.flags, [flag]: true }),
    );
  }
  if (changed || !(await ports.activationRecorded(flag, environment))) {
    await ports.recordActivation(flag, environment);
  }
  return { flag, environment, path, proof, changed };
}

async function readWindowOrRefuse(
  ports: ActivationPorts,
  request: AppFlagRequest,
): Promise<ActivationReading> {
  try {
    return await ports.readWindow(request);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new FlagError(
      `the evidence read failed, so ${request.flag} stays off: ${reason}. Fix the read, then rerun.`,
    );
  }
}

export async function flagProof(
  windows: AppFlagWindows,
  flag: string,
  digest: string,
  environments: readonly string[],
): Promise<FlagProof | undefined> {
  for (const environment of environments) {
    const record = (await windows.list(flag, environment)).find(
      (w) =>
        w.kind === "verification" &&
        w.result === "confirmed" &&
        w.digest === digest,
    );
    if (record !== undefined) {
      return { environment, path: record.path };
    }
  }
  return undefined;
}
