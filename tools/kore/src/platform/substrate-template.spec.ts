import { describe, expect, test } from "vitest";
import { renderedSubstrate } from "./substrate-template.js";

const setupConfigMap = (template: string) => `apiVersion: v1
kind: ConfigMap
metadata:
  name: substrate-setup
  namespace: setup-ns
data:
  actor-template.json: '${JSON.stringify({ metadata: { atespace: "agent-runtime", name: template } })}'
`;
const ledgerConfigMap = `apiVersion: v1
kind: ConfigMap
metadata:
  name: golden-snapshot-digests
  namespace: setup-ns
`;
const recordCronJob = `apiVersion: batch/v1
kind: CronJob
metadata:
  name: golden-digest-record
  namespace: cron-ns
`;

describe("renderedSubstrate", () => {
  test("reads the template name, the ledger namespace and the CronJob namespace from the rendered chart", async () => {
    const manifests = [
      setupConfigMap("sandbox-0123456789ab"),
      ledgerConfigMap,
      recordCronJob,
    ].join("---\n");

    await expect(renderedSubstrate(manifests)).resolves.toEqual({
      templateName: "sandbox-0123456789ab",
      namespaces: { cron: "cron-ns", ledger: "setup-ns" },
    });
  });

  test("refuses a chart that renders no substrate-setup ConfigMap, and names sandbox.image", async () => {
    await expect(
      renderedSubstrate([ledgerConfigMap, recordCronJob].join("---\n")),
    ).rejects.toThrow(/substrate-setup.*sandbox\.image/s);
  });

  test("refuses an actor template with no metadata name, and names the key", async () => {
    const manifests = [
      `apiVersion: v1
kind: ConfigMap
metadata:
  name: substrate-setup
  namespace: setup-ns
data:
  actor-template.json: '{"metadata":{}}'
`,
      ledgerConfigMap,
      recordCronJob,
    ].join("---\n");

    await expect(renderedSubstrate(manifests)).rejects.toThrow(
      /actor-template\.json.*metadata\.name.*agent-runtime-sandboxes\.yaml.*kore platform up --environment local again/s,
    );
  });

  test("refuses a rendered chart with no record CronJob, and names it", async () => {
    const manifests = [
      setupConfigMap("sandbox-0123456789ab"),
      ledgerConfigMap,
    ].join("---\n");

    await expect(renderedSubstrate(manifests)).rejects.toThrow(
      /golden-digest-record/,
    );
  });

  test("refuses text that is not YAML manifests, and says the chart did not render", async () => {
    await expect(renderedSubstrate("key: [unclosed")).rejects.toThrow(
      /did not render/,
    );
  });
});
