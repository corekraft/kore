import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

const pushedNamespace = "observability";
const pushTargetService = "kore-event-push-target";
const pushTargetPort = 9091;
const contractGauge = "kore_event_pushed_timestamp_seconds";
const contractLabel = "event";
const eventRuleUid = "kore-platform-event-pushed";

async function renderWithEventPush(): Promise<string> {
  const chart = join(await findRoot(), "infra/observability/config");
  const { stdout } = await run("helm", [
    "template",
    "kore-observability-config",
    chart,
    "--namespace",
    "observability",
    "--set-json",
    JSON.stringify({ features: { "event-push-target": true } }),
  ]);
  return stdout;
}

interface EventRule {
  data: { refId: string; model: { expr?: string } }[];
  annotations: Record<string, string>;
}

function eventRule(rendered: string): EventRule {
  const document = rendered
    .split(/^---$/m)
    .find((doc) => doc.includes("name: kore-platform-alert-rules"));
  assert.ok(document, "the platform alert ConfigMap is rendered");
  const marker = "  platform-alerts.yaml: |\n";
  const start = document.indexOf(marker);
  assert.ok(start >= 0, "the platform alert file is rendered");
  const body = document
    .slice(start + marker.length)
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  const file = JSON.parse(body) as {
    groups: { rules: (EventRule & { uid: string })[] }[];
  };
  const rule = file.groups
    .flatMap((group) => group.rules)
    .find((r) => r.uid === eventRuleUid);
  assert.ok(rule, "the event notice rule is rendered");
  return rule;
}

test("the rule reads the age of the gauge a requester pushes, by the name the contract gives", async () => {
  const rule = eventRule(await renderWithEventPush());
  const query = rule.data.find((d) => d.refId === "A");
  assert.equal(query?.model.expr, `time() - ${contractGauge}`);
});

test("the rule's summary names the event by the label the contract gives, so a requester's event is named", async () => {
  const rule = eventRule(await renderWithEventPush());
  assert.match(
    rule.annotations["summary"] ?? "",
    new RegExp(`\\$labels\\.${contractLabel}\\b`),
  );
});

test("a requester pushes to the push target Service in observability on its port, cluster-internal only", async () => {
  const chart = join(await findRoot(), "infra/charts/event-push-target");
  const { stdout: rendered } = await run("helm", [
    "template",
    pushTargetService,
    chart,
    "--namespace",
    pushedNamespace,
  ]);
  const service = rendered
    .split(/^---$/m)
    .find(
      (doc) =>
        /^kind: Service$/m.test(doc) &&
        new RegExp(`^  name: ${pushTargetService}$`, "m").test(doc),
    );
  assert.ok(service, "the push target Service is rendered");
  assert.match(service, new RegExp(`^  namespace: ${pushedNamespace}$`, "m"));
  assert.match(service, /^  type: ClusterIP$/m);
  assert.match(service, new RegExp(`port: ${pushTargetPort}\\b`));
});
