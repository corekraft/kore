import type { PathGetter } from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

const PUBLIC_API = "https://api.github.com/";
const TIMEOUT_MS = 30_000;
const HEADERS = {
  accept: "application/vnd.github+json",
  "user-agent": "kore-host-update",
};

const unfinished = (what: string, url: string, error: unknown) =>
  new HostUpdateReadError(
    `Could not read ${what}: the request to ${url} did not finish (${String(error)}). Check the network, then rerun.`,
  );

const expectedFailure = (error: unknown) =>
  error instanceof TypeError ||
  (error instanceof DOMException &&
    (error.name === "TimeoutError" || error.name === "AbortError"));

const statusAdvice = (status: number) => {
  if (status === 403 || status === 429) {
    return "A 403 or 429 is a rate limit; wait for it to reset, then rerun.";
  }
  if (status >= 500) {
    return "GitHub failed; wait, then rerun.";
  }
  return "Check the path, then rerun.";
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
      if (!expectedFailure(error)) {
        throw error;
      }
      throw unfinished(what, url, error);
    }
    if (response.status !== 200) {
      throw new HostUpdateReadError(
        `Could not read ${what}: GitHub answered ${response.status} for ${url}. ${statusAdvice(response.status)}`,
      );
    }
    try {
      return (await response.json()) as unknown;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new HostUpdateReadError(
          `Could not read ${what}: GitHub's answer for ${url} is not JSON. Rerun the command.`,
        );
      }
      if (!expectedFailure(error)) {
        throw error;
      }
      throw unfinished(what, url, error);
    }
  };
}
