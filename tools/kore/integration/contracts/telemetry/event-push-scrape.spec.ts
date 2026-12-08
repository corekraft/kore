import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

const pushFlag = "event-push-target";
const pushService = "kore-event-push-target";
const pushNamespace = "observability";
const pushPort = 9091;
const ruleConfigMap = "kore-prometheus-rules";
const scrapeKey = "event-push-target-scrape.yaml";

async function renderObservabilityConfig(
  features: Record<string, boolean>,
): Promise<string> {
  const chart = join(await findRoot(), "infra/observability/config");
  const { stdout } = await run("helm", [
    "template",
    "kore-observability-config",
    chart,
    "--namespace",
    pushNamespace,
    "--set-json",
    JSON.stringify({ features }),
  ]);
  return stdout;
}

function ruleConfigMapDocument(rendered: string): string {
  const document = rendered
    .split(/^---$/m)
    .find((doc) => new RegExp(`^  name: ${ruleConfigMap}$`, "m").test(doc));
  assert.ok(document, "the Prometheus rule ConfigMap is rendered");
  return document;
}

function scrapeFileBody(document: string): string {
  const marker = `  ${scrapeKey}: |\n`;
  const start = document.indexOf(marker);
  assert.ok(start >= 0, "the scrape file is a key of the rule ConfigMap");
  return document
    .slice(start + marker.length)
    .split("\n")
    .filter((line) => line.startsWith("    "))
    .map((line) => line.slice(4))
    .join("\n");
}

test("with event-push-target on, the rule ConfigMap carries one scrape file of Prometheus scrape configs", async () => {
  const body = scrapeFileBody(
    ruleConfigMapDocument(
      await renderObservabilityConfig({ [pushFlag]: true }),
    ),
  );
  assert.match(body, /^scrape_configs:$/m);
  assert.equal([...body.matchAll(/^\s*- job_name: /gm)].length, 1);
});

test("the scrape job reads the push target Service in observability on its port, and nothing else", async () => {
  const body = scrapeFileBody(
    ruleConfigMapDocument(
      await renderObservabilityConfig({ [pushFlag]: true }),
    ),
  );
  assert.match(body, /^\s*- job_name: kore-event-push-target$/m);
  const targets = [...body.matchAll(/targets: \[(.*)\]/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(targets, [
    `"${pushService}.${pushNamespace}.svc:${pushPort}"`,
  ]);
});

test("the scrape job keeps the job and instance labels the requester pushes, as Pushgateway requires", async () => {
  const body = scrapeFileBody(
    ruleConfigMapDocument(
      await renderObservabilityConfig({ [pushFlag]: true }),
    ),
  );
  assert.match(body, /^\s*honor_labels: true$/m);
});

test("with event-push-target off, the rule ConfigMap holds no scrape file, so the chart renders as on main", async () => {
  const rendered = await renderObservabilityConfig({ [pushFlag]: false });
  const document = ruleConfigMapDocument(rendered);
  assert.equal(document.includes(scrapeKey), false);
  assert.equal(document.includes(pushService), false);
  assert.match(document, /^  platform\.yaml: /m);
});

test("with event-push-target off, the rule ConfigMap renders the same as with the flag absent", async () => {
  assert.equal(
    await renderObservabilityConfig({ [pushFlag]: false }),
    await renderObservabilityConfig({}),
  );
});
