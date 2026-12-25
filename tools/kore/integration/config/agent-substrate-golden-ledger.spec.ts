import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";
const url =
  "https://10.0.0.1:443/api/v1/namespaces/setup/configmaps/golden-snapshot-digests";

const configMap = (data?: Record<string, string>) => ({
  apiVersion: "v1",
  kind: "ConfigMap",
  metadata: {
    name: "golden-snapshot-digests",
    namespace: "setup",
    resourceVersion: "41",
    labels: { "app.kubernetes.io/managed-by": "Helm" },
  },
  ...(data && { data }),
});

async function ledger(...answers: Response[]) {
  const file = join(await findRoot(), scripts, "cluster.mjs");
  const { openLedger } = await import(pathToFileURL(file).href);
  const calls: { url: string; method: string; body?: unknown }[] = [];
  const opened = openLedger({
    api: "https://10.0.0.1:443",
    token: "a made-up token",
    namespace: "setup",
    name: "golden-snapshot-digests",
    fetch: async (asked: string, init: RequestInit) => {
      calls.push({
        url: asked,
        method: init.method!,
        ...(init.body !== undefined && {
          body: JSON.parse(init.body as string),
        }),
      });
      return answers.shift()!;
    },
  });
  return { opened, calls };
}

const answer = (body: object) => new Response(JSON.stringify(body));

test("has no record while the ConfigMap holds no data", async () => {
  const { opened, calls } = await ledger(answer(configMap()));
  expect((await opened.read()).record).toBeUndefined();
  expect(calls).toEqual([{ url, method: "GET" }]);
});

test("reads the record from the key digests.json of the ConfigMap", async () => {
  const record = { version: 1, snapshots: [] };
  const { opened } = await ledger(
    answer(configMap({ "digests.json": JSON.stringify(record) })),
  );
  expect((await opened.read()).record).toEqual(record);
});

test("says what to do when the record in the ConfigMap is not JSON", async () => {
  const { opened } = await ledger(
    answer(configMap({ "digests.json": "edited by hand" })),
  );
  await expect(opened.read()).rejects.toThrow(
    "The key digests.json of the ConfigMap setup/golden-snapshot-digests is not valid JSON. Nothing was written. Find out who changed it. To record again, remove the key, open the writes of the store, build the golden snapshot again, run record, close the writes and run verify.",
  );
});

test("writes the record over the version that it read, and keeps the rest", async () => {
  const found = configMap();
  const { opened, calls } = await ledger(answer(found), answer(found));
  const { version } = await opened.read();
  await opened.write({ version: 1, snapshots: [] }, version);
  expect(calls[1]).toEqual({
    url,
    method: "PUT",
    body: configMap({ "digests.json": '{"version":1,"snapshots":[]}' }),
  });
});

test("says to run again when another write came first", async () => {
  const { opened } = await ledger(
    answer(configMap()),
    new Response("{}", { status: 409 }),
  );
  const { version } = await opened.read();
  await expect(
    opened.write({ version: 1, snapshots: [] }, version),
  ).rejects.toThrow("Nothing was written. Run the Job again.");
});

test("names the call that the API refused", async () => {
  const { opened } = await ledger(new Response("{}", { status: 403 }));
  await expect(opened.read()).rejects.toThrow(
    "answered 403 to the GET of the ConfigMap setup/golden-snapshot-digests",
  );
});
