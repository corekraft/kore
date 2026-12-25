import { setTimeout as sleep } from "node:timers/promises";
import { openLedger } from "./cluster.mjs";
import { digestRun } from "./record.mjs";
import { openStore } from "./store.mjs";

const storeTries = 5;
const storeWaitMilliseconds = 2000;
const storeLimitMilliseconds = 10000;

const noStore = (error, url, tried) =>
  new Error(
    `Cannot reach the store at ${new URL(url).host} (${error.cause?.code ?? error.message}${tried > 1 ? `, ${tried} tries` : ""}). Check that the pod of ate-golden-store is ready. Then run the Job again.`,
    { cause: error },
  );

const unreachable =
  /^(ECONNREFUSED|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|EHOSTUNREACH|ENETUNREACH)$/;

const noApi = (error) =>
  unreachable.test(error.cause?.code)
    ? new Error(
        `Cannot reach the Kubernetes API (${error.cause.code}). The address of the API server can have changed since the install. Run \`kore platform up --environment <environment>\` again, then run the Job again.`,
      )
    : error;

const reach =
  (fetch, failed, now, tries = 1, wait, log) =>
  async (url, init) => {
    const started = now().getTime();
    for (let tried = 1; ; tried += 1) {
      try {
        return await fetch(url, init);
      } catch (error) {
        const next = now().getTime() - started + storeWaitMilliseconds;
        if (
          tried === tries ||
          next > storeLimitMilliseconds ||
          error.cause?.code !== "ECONNREFUSED"
        ) {
          throw failed(error, url, tried);
        }
        log(
          `Try ${tried} of ${tries}: the store at ${new URL(url).host} refused the connection (ECONNREFUSED). The Job tries again.`,
        );
        await wait(storeWaitMilliseconds);
      }
    }
  };

const address = (host, port) =>
  `${host.includes(":") ? `[${host}]` : host}:${port}`;

export function digestJob({
  mode,
  env,
  token,
  fetch,
  now,
  wait = sleep,
  log = console.log,
}) {
  function setting(name) {
    if (!env[name]) {
      throw new Error(
        `${name} is not set. Run the CronJob that the chart makes, with no change to its environment.`,
      );
    }
    return env[name];
  }
  return digestRun({
    mode,
    atespace: setting("ATESPACE"),
    store: openStore({
      endpoint: `http://${address(setting("ATE_GOLDEN_STORE_SERVICE_HOST"), setting("ATE_GOLDEN_STORE_SERVICE_PORT"))}`,
      region: setting("AWS_REGION"),
      bucket: setting("STORE_BUCKET"),
      key: setting("AWS_ACCESS_KEY_ID"),
      secret: setting("AWS_SECRET_ACCESS_KEY"),
      fetch: reach(fetch, noStore, now, storeTries, wait, log),
      now,
    }),
    ledger: openLedger({
      api: `https://${address(setting("KUBERNETES_SERVICE_HOST"), setting("KUBERNETES_SERVICE_PORT"))}`,
      token,
      namespace: setting("LEDGER_NAMESPACE"),
      name: setting("LEDGER_NAME"),
      fetch: reach(fetch, noApi, now),
    }),
    now: () => now().toISOString(),
  });
}
