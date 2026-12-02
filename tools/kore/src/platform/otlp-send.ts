import { otlpByName, otlpHostname, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { loadLocalCa } from "../security/index.js";
import { postOtlpToName } from "./otlp-name.js";

export type SyntheticPayloads = Record<"traces" | "logs" | "metrics", object>;

export async function sendSyntheticSignals(
  repository: Repository,
  runner: Runner,
  payloads: SyntheticPayloads,
): Promise<void> {
  const { environment } = repository;
  if (!otlpByName(environment)) {
    throw new Error(
      `environment ${environment.name} reaches OTLP only by name, and otlp-route is off there; turn otlp-route on in the environment's overlay (ADR 0140), then converge the environment again`,
    );
  }
  const ca = await loadLocalCa(repository, runner);
  const url = `https://${otlpHostname(environment)}`;
  for (const signal of ["traces", "logs", "metrics"] as const) {
    await postOtlpToName({ url, ca, signal, payload: payloads[signal] });
  }
}
