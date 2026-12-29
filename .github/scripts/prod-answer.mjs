import { fileURLToPath } from "node:url";

export const TRIES = 3;
export const TRY_TIMEOUT_MS = 30000;
export const GAP_MS = 30000;

export function statusReader(fetchImpl = fetch) {
  return async (url) => {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(TRY_TIMEOUT_MS),
      redirect: "manual",
    });
    return response.status;
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const WEB_PROTOCOLS = new Set(["http:", "https:"]);

function isNoAnswer(error) {
  return (
    error?.name === "TimeoutError" ||
    error?.name === "AbortError" ||
    (error?.name === "TypeError" && error.cause !== undefined)
  );
}

async function tryOnce(read, url) {
  try {
    return { status: await read(url) };
  } catch (error) {
    if (!isNoAnswer(error)) {
      throw error;
    }
    const code = error.cause?.code;
    return {
      status: null,
      reason: code === undefined ? error.name : `${error.name}, ${code}`,
    };
  }
}

function isWebAddress(url) {
  try {
    return WEB_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

function checkAddress(url) {
  if (!isWebAddress(url)) {
    throw new Error(
      "The address is not an http or https web address. Set PROD_TILES_URL in the env of the prod-answer-check workflow to the public tiles address of prod.",
    );
  }
}

function isDown(attempt) {
  return (
    attempt.status === null || (attempt.status >= 500 && attempt.status <= 599)
  );
}

function describeTry(attempt) {
  return attempt.status === null
    ? `prod did not answer (${attempt.reason})`
    : `prod answered with server error status ${attempt.status}`;
}

function failureMessage(tries) {
  return `Prod did not answer on ${tries} tries in a row. A try counts as no answer when it times out, cannot connect, or gets a 5xx status. Check that prod serves its tiles address. The next scheduled run of prod-answer-check reads prod again.`;
}

export async function checkProd({
  url,
  read = statusReader(),
  pause = sleep,
  gapMs = GAP_MS,
  tries = TRIES,
  log = console.log,
}) {
  checkAddress(url);
  for (let number = 1; number <= tries; number += 1) {
    const attempt = await tryOnce(read, url);
    if (!isDown(attempt)) {
      log(
        `Try ${number} of ${tries}: prod answered with status ${attempt.status}.`,
      );
      return { answered: true, tries: number };
    }
    log(`Try ${number} of ${tries}: ${describeTry(attempt)}.`);
    if (number < tries) {
      await pause(gapMs);
    }
  }
  return { answered: false, tries, message: failureMessage(tries) };
}

export async function runFromEnv({
  env,
  read = statusReader(),
  pause = sleep,
  log = console.log,
  error = console.error,
}) {
  const url = env.PROD_TILES_URL;
  if (!url) {
    error(
      "PROD_TILES_URL is not set. Set it in the env of the prod-answer-check workflow to the public tiles address of prod.",
    );
    return 1;
  }
  const result = await checkProd({ url, read, pause, log });
  if (result.answered) {
    return 0;
  }
  error(result.message);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await runFromEnv({ env: process.env });
}
