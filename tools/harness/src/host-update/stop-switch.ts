import { STOP_LABEL } from "./allowlist.js";
import type { PathGetter } from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

export type StopSwitch = "clear" | "open" | "unreadable";

export async function readStopSwitch(
  get: PathGetter,
  repo: string,
): Promise<StopSwitch> {
  let value: unknown;
  try {
    value = await get(
      `repos/${repo}/issues?labels=${STOP_LABEL}&state=open&per_page=100`,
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
