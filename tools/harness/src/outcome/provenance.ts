import { IdeaError } from "../idea/index.js";
import type { Outcome, Provenance } from "./model.js";

export const PROVENANCE_FLAG = "proof-provenance";

export interface ProvenancePorts {
  enabled(): Promise<boolean>;
  build(): Promise<string>;
  wiring(flag: string, environment: string): Promise<string>;
}

export function wiringValue(flag: string, on: boolean, digest: string): string {
  return `${flag} ${on ? "on" : "off"}; features ${digest}`;
}

function exercisedPath(path: string | undefined): string {
  const collapsed = (path ?? "").replace(/\s+/g, " ").trim();
  if (collapsed === "") {
    throw new IdeaError(
      "Missing --path; a flag live-run proof with provenance names the flagged path it exercised, for example the handler or command, so the record says what ran.",
    );
  }
  if (collapsed.includes("<!--")) {
    throw new IdeaError(
      "--path must not contain an HTML comment; it could forge the marker that tells a rerun the outcome is posted, so reword it.",
    );
  }
  return collapsed;
}

export async function proofProvenance(
  ports: ProvenancePorts,
  outcome: Outcome,
  path: string | undefined,
): Promise<Provenance | undefined> {
  const flag = outcome.flag;
  const flagLiveRun =
    flag !== undefined &&
    outcome.kind === "verification" &&
    outcome.source === "live-run";
  if (!(await ports.enabled())) {
    if (path !== undefined) {
      throw new IdeaError(
        "--path is recorded only while proof-provenance is on in the local overlay, and it is off, so drop --path.",
      );
    }
    return undefined;
  }
  if (!flagLiveRun) {
    if (path !== undefined) {
      throw new IdeaError(
        "--path names the flagged path a live flag proof exercised, and this outcome is not one, so drop --path. A flag proof needs --flag, --environment, --kind verification and --source live-run.",
      );
    }
    return undefined;
  }
  const exercised = exercisedPath(path);
  const build = await ports.build();
  const wiring = await ports.wiring(flag.name, flag.environment);
  return { build, wiring, path: exercised };
}
