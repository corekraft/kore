import { ROLLOUT_STOP_LABEL, STOP_LABEL } from "./allowlist.js";
import type { PathGetter } from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

export type StopSwitch = "clear" | "open" | "unreadable";

async function readLabel(
  get: PathGetter,
  repo: string,
  label: string,
): Promise<StopSwitch> {
  let value: unknown;
  try {
    value = await get(
      `repos/${repo}/issues?labels=${label}&state=open&per_page=100`,
      "the stop switch issues",
    );
  } catch (error) {
    if (error instanceof HostUpdateReadError) {
      return "unreadable";
    }
    throw error;
  }
  if (!Array.isArray(value)) {
    return "unreadable";
  }
  return value.length === 0 ? "clear" : "open";
}

export function readStopSwitch(
  get: PathGetter,
  repo: string,
): Promise<StopSwitch> {
  return readLabel(get, repo, STOP_LABEL);
}

export async function readRolloutStopSwitch(
  get: PathGetter,
  repo: string,
): Promise<StopSwitch> {
  const rollout = await readLabel(get, repo, ROLLOUT_STOP_LABEL);
  const hostUpdate = await readLabel(get, repo, STOP_LABEL);
  if (rollout === "open" || hostUpdate === "open") {
    return "open";
  }
  if (rollout === "unreadable" || hostUpdate === "unreadable") {
    return "unreadable";
  }
  return "clear";
}
