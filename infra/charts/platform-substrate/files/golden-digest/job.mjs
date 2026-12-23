import { openLedger } from "./cluster.mjs";
import { digestRun } from "./record.mjs";
import { openStore } from "./store.mjs";

const api =
  "Set goldenDigest.apiServerCidrs in the values of kore-agent-substrate to the addresses that `kubectl get service kubernetes -n default` and `kubectl get endpointslices -n default` show, each with /32.";
const storePod = "Check that the pod of ate-golden-store is ready.";

const reach = (fetch, what, action) => async (url, init) => {
  try {
    return await fetch(url, init);
  } catch (error) {
    const cause = error.cause?.code ?? error.message;
    throw new Error(
      `Cannot reach ${what} at ${new URL(url).host} (${cause}). ${action}`,
      { cause: error },
    );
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
      fetch: reach(fetch, "the store", storePod),
      now,
    }),
    ledger: openLedger({
      api: `https://${address(setting("KUBERNETES_SERVICE_HOST"), setting("KUBERNETES_SERVICE_PORT"))}`,
      token,
      namespace: setting("LEDGER_NAMESPACE"),
      name: setting("LEDGER_NAME"),
      fetch: reach(fetch, "the Kubernetes API", api),
    }),
    now: () => now().toISOString(),
  });
}
