import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const namespace = "agent-runtime--local";
const flag = "features.agent-runtime-sandbox-reports=true";
const localValues = "infra/environments/local/values/agent-runtime.yaml";
const reportsBase = "http://undercurrent-bff.undercurrent--local.svc.cluster.local";

interface Document {
  kind: string;
  metadata?: { name: string };
  spec?: {
    template?: {
      spec: {
        containers: {
          env: { name: string; value?: string }[];
          volumeMounts: { name: string; mountPath: string }[];
        }[];
        volumes: { name: string; projected?: { sources: unknown[] } }[];
      };
    };
    egress?: { to?: unknown[]; ports?: unknown[] }[];
  };
}

async function chart(...args: string[]): Promise<Document[]> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    "--namespace",
    namespace,
    ...args,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Document | null)
    .filter((document): document is Document => document !== null);
}

function podOf(documents: Document[]) {
  return documents.find(({ kind }) => kind === "Deployment")!.spec!.template!
    .spec;
}

function policyOf(documents: Document[]) {
  return documents.find(({ kind }) => kind === "NetworkPolicy")!.spec!;
}

test("the chart with the feature off gives no route address, no token and no egress to Undercurrent", async () => {
  const documents = await chart();
  const pod = podOf(documents);
  const names = pod.containers[0]!.env.map(({ name }) => name);

  expect(names).not.toContain("AGENTRUNTIME_UNDERCURRENT_BASE");
  expect(names).not.toContain("AGENTRUNTIME_UNDERCURRENT_TOKENFILE");
  expect(pod.volumes.map(({ name }) => name)).not.toContain("undercurrent");
  expect(JSON.stringify(policyOf(documents).egress)).not.toContain(
    "undercurrent-bff",
  );
});

test("the chart with the feature on and the kore-local values gives the route address and the projected token", async () => {
  const documents = await chart(
    "--set",
    flag,
    "-f",
    join(await findRoot(), localValues),
  );
  const pod = podOf(documents);
  const env = Object.fromEntries(
    pod.containers[0]!.env.map(({ name, value }) => [name, value]),
  );

  expect(env.AGENTRUNTIME_UNDERCURRENT_BASE).toBe(reportsBase);
  expect(env.AGENTRUNTIME_UNDERCURRENT_TOKENFILE).toBe(
    "/var/run/secrets/undercurrent/token",
  );
  expect(pod.containers[0]!.volumeMounts).toContainEqual({
    name: "undercurrent",
    mountPath: "/var/run/secrets/undercurrent",
    readOnly: true,
  });
  const volume = pod.volumes.find(({ name }) => name === "undercurrent")!;
  expect(JSON.stringify(volume.projected)).toContain(
    '"audience":"undercurrent-registration"',
  );
});

test("the chart with the feature on opens the egress to the Undercurrent pods on port 8080 and the mesh port 15008 only", async () => {
  const documents = await chart(
    "--set",
    flag,
    "-f",
    join(await findRoot(), localValues),
  );
  const rule = policyOf(documents).egress!.find((entry) =>
    JSON.stringify(entry.to).includes("undercurrent-bff"),
  )!;

  expect(JSON.stringify(rule.to)).toContain("undercurrent--local");
  expect(rule.ports).toEqual([
    { protocol: "TCP", port: 8080 },
    { protocol: "TCP", port: 15008 },
  ]);
});

test("the chart with the feature on refuses a render that names no route address", async () => {
  await expect(chart("--set", flag, "--set", "undercurrent.namespace=undercurrent--local")).rejects.toThrow(
    "undercurrent.base is empty",
  );
});

test("the chart with the feature on refuses a render that names no namespace", async () => {
  await expect(chart("--set", flag, "--set", `undercurrent.base=${reportsBase}`)).rejects.toThrow(
    "undercurrent.namespace is empty",
  );
});
