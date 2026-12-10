import type { PathGetter } from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

const PUBLIC_API = "https://api.github.com/";
const TIMEOUT_MS = 30_000;
const HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "kore-host-update",
};

export function publicPathGetter(fetcher: typeof fetch): PathGetter {
  return async (path, what) => {
    const url = `${PUBLIC_API}${path}`;
    let response: Response;
    try {
      response = await fetcher(url, {
        method: "GET",
        headers: HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new HostUpdateReadError(
        `Could not read ${what}: the request to ${url} did not finish (${String(error)}). Check the network, then rerun.`,
      );
    }
    if (response.status !== 200) {
      throw new HostUpdateReadError(
        `Could not read ${what}: GitHub answered ${response.status} for ${url}. A 403 or 429 is a rate limit; wait for it to reset, then rerun.`,
      );
    }
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new HostUpdateReadError(
        `Could not read ${what}: GitHub's answer for ${url} is not JSON. Rerun the command.`,
      );
    }
  };
}
