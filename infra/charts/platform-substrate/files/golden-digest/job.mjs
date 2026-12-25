import { openLedger } from "./cluster.mjs";
import { digestRun } from "./record.mjs";
import { openStore } from "./store.mjs";

const noStore = (error, url) =>
  new Error(
    `Cannot reach the store at ${new URL(url).host} (${error.cause?.code ?? error.message}). Check that the pod of ate-golden-store is ready.`,
    { cause: error },
  );

const noApi = (error) =>
  new Error(
    `Cannot reach the Kubernetes API (${error.cause?.code ?? "no error code"}). The address of the API server can have changed since the install. Run \`kore platform up --environment <environment>\` again.`,
  );

const reach = (fetch, failed) => async (url, init) => {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw failed(error, url);
  }
};

const address = (host, port) =>
  `${host.includes(":") ? `[${host}]` : host}:${port}`;

export function digestJob({ mode, env, token, fetch, now }) {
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
      fetch: reach(fetch, noStore),
      now,
    }),
    ledger: openLedger({
      api: `https://${address(setting("KUBERNETES_SERVICE_HOST"), setting("KUBERNETES_SERVICE_PORT"))}`,
      token,
      namespace: setting("LEDGER_NAMESPACE"),
      name: setting("LEDGER_NAME"),
      fetch: reach(fetch, noApi),
    }),
    now: () => now().toISOString(),
  });
}
