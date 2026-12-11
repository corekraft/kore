import { IdeaRepository } from "../idea/index.js";
import type { Clock, FileSystem } from "../runtime/index.js";
import { UNRECORDED_WINDOWS, type ProofSources } from "./app-windows.js";
import { clearanceAccepted } from "./clearance.js";
import { measuringRule } from "./measurement.js";
import { clearanceProof, findProof } from "./proof.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { readOverlays } from "./read-overlays.js";

export interface UnprovenFlag {
  flag: string;
  environment: string;
  path: string;
  production?: boolean;
}

export interface WaivedFlag extends UnprovenFlag {
  idea: string;
  proof: string;
}

export interface ProofAudit {
  unproven: UnprovenFlag[];
  waived: WaivedFlag[];
  measuring: UnprovenFlag[];
}

export const VPS_ENVIRONMENT = "vps";

export async function proofAudit(
  fs: FileSystem,
  clock: Clock,
  base: string,
  environment?: string,
): Promise<ProofAudit> {
  const repo = new IdeaRepository(fs, clock, base);
  const audit: ProofAudit = { unproven: [], waived: [], measuring: [] };
  const measures = await measuringRule(fs, base);
  const overlays = await readOverlays(fs, base);
  const platform = new Set(overlays.flatMap((o) => Object.keys(o.features)));
  const sources: ProofSources = {
    isAppFlag: (flag) => !platform.has(flag),
    windows: UNRECORDED_WINDOWS,
  };
  for (const overlay of overlays) {
    if (environment !== undefined && overlay.environment !== environment) {
      continue;
    }
    const names = await proofEnvironments(fs, base, overlay, overlays);
    for (const [flag, on] of Object.entries(overlay.features)) {
      if (!on) {
        continue;
      }
      const proof =
        (await findProof(repo, flag, names, sources, overlay.production)) ??
        (await clearanceProof(repo, flag, overlay.environment, () =>
          clearanceAccepted(fs, base),
        ));
      if (proof === undefined) {
        const found = {
          flag,
          environment: overlay.environment,
          path: overlay.path,
          production: overlay.production === true,
        };
        const bucket = measures(flag, overlay)
          ? audit.measuring
          : audit.unproven;
        bucket.push(found);
      } else if (proof.source === "owner-waiver") {
        audit.waived.push({
          flag,
          environment: overlay.environment,
          path: overlay.path,
          idea: proof.idea,
          proof: proof.path,
        });
      }
    }
  }
  return audit;
}

export async function unprovenFlags(
  fs: FileSystem,
  clock: Clock,
  base: string,
): Promise<UnprovenFlag[]> {
  return (await proofAudit(fs, clock, base)).unproven;
}

export function unprovenLine(u: UnprovenFlag): string {
  const outcome = u.production
    ? "with no live-run verification outcome. An owner waiver does not count in a production environment (ADR 0147)."
    : "with no verification outcome.";
  return `Flag ${u.flag} is on in ${u.environment} (${u.path}) ${outcome} Set it back to false, then turn it on with \`harness flag activate ${u.flag} --environment ${u.environment}\` once a live run is recorded.`;
}

export function measuringLine(u: UnprovenFlag): string {
  return `Flag ${u.flag} is on in ${u.environment} (${u.path}) for measurement, with no verification outcome yet. That is not a violation. Leaving ${u.environment} needs a verification outcome.`;
}

export function waivedLine(w: WaivedFlag): string {
  return `Flag ${w.flag} is on in ${w.environment} (${w.path}) under an owner waiver, not a live run: ${w.proof}.`;
}

export async function vpsUnprovenFlags(
  fs: FileSystem,
  clock: Clock,
  base: string,
): Promise<UnprovenFlag[]> {
  const { unproven, waived } = await proofAudit(
    fs,
    clock,
    base,
    VPS_ENVIRONMENT,
  );
  return [...unproven, ...waived]
    .map(({ flag, environment, path }) => ({ flag, environment, path }))
    .sort((a, b) => a.flag.localeCompare(b.flag));
}

export function vpsLine(u: UnprovenFlag): string {
  return `Flag ${u.flag} is on in ${u.environment} (${u.path}) with no live-run outcome. Set it back to false, then turn it on with \`harness flag activate ${u.flag} --environment ${u.environment}\` once a live run is recorded.`;
}
