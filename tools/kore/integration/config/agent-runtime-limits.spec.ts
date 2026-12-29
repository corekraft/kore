import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

interface Deployment {
  kind: string;
  spec: {
    template: {
      spec: { containers: { env: { name: string; value?: string }[] }[] };
    };
  };
}

async function limitsOfThePod(limits?: unknown): Promise<unknown> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    ...(limits
      ? ["--set-json", `serviceLimits=${JSON.stringify(limits)}`]
      : []),
  ]);
  const deployment = parseAllDocuments(stdout)
    .map((document) => document.toJS() as Deployment | null)
    .find((manifest) => manifest?.kind === "Deployment")!;
  const env = deployment.spec.template.spec.containers[0]!.env.find(
    (entry) => entry.name === "SPRING_APPLICATION_JSON",
  );
  return env && (JSON.parse(env.value!) as unknown);
}

test("with no limit in the values, the chart changes no limit of the service", async () => {
  expect(await limitsOfThePod()).toBeUndefined();
});

test("each limit in the values reaches the pod of the service", async () => {
  const limits = {
    sizes: { standard: { vcpu: 2, "memory-gib": 4 } },
    "shape-limits": { vcpu: { max: 4 } },
    "warm-pool": 0,
    quotas: { factory: 4 },
    "quotas-default": 1,
    expiry: { "idle-hours": 1 },
  };

  expect(await limitsOfThePod(limits)).toEqual({ "agent-runtime": limits });
});

test("the chart refuses a name in the limits that is not a limit of the service", async () => {
  await expect(
    limitsOfThePod({ kubernetes: { "base-url": "https://example.invalid" } }),
  ).rejects.toThrow(
    /serviceLimits\.kubernetes is not a limit of the service\. Set sizes, shape-limits, warm-pool, quotas, quotas-default or expiry/,
  );
});
