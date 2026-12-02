import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadavg } from "node:os";
import test from "node:test";
import {
  gatewayEntryPort,
  loadRepository,
  platformPlan,
  internalGateway,
} from "../config/index.js";
import { ProcessRunner, liveEnvironment } from "../runtime/index.js";
import { HostConditions } from "./ingress-host.js";
import { mkcertRoot } from "./gateway-cluster.live.js";
import { ingressMeasurementDefaults } from "./ingress-measurement.js";
import { RatedMeasurement } from "./ingress-rated-measurement.js";
import { parseTargetRate, targetRateVariable } from "./ingress-pacing.js";

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to opt into a live platform"
      : false,
  timeout: 15 * 60 * 1000,
};

test(
  "measures the Gateway pods under the fixed load without changing cluster resources",
  live,
  async () => {
    const repository = await loadRepository(liveEnvironment());
    const { kubeContext } = repository.environment;
    const gateway = internalGateway(repository.environment);
    const target = parseTargetRate(process.env[targetRateVariable]);
    const runner = new ProcessRunner();
    const measurement = new RatedMeasurement(
      runner,
      runner,
      {
        ...ingressMeasurementDefaults,
        ...(target === undefined ? {} : { targetRequestsPerSecond: target }),
        kubeContext,
        gateway: { namespace: gateway.namespace, name: gateway.name },
        hostname: platformPlan(repository.environment).domain,
        port: gatewayEntryPort,
        caRoot: await mkcertRoot(runner),
      },
      {
        sleep: (seconds) =>
          new Promise((resolve) => setTimeout(resolve, seconds * 1000)),
        loadAverage: () => loadavg()[0] ?? Number.POSITIVE_INFINITY,
        now: () => performance.now(),
      },
      new HostConditions(runner, `${kubeContext}-server-0`, {
        loadAverages: () => {
          const [one = 0, five = 0, fifteen = 0] = loadavg();
          return [one, five, fifteen];
        },
        platform: process.platform,
        readFile: (path) => readFile(path, "utf8"),
      }),
    );
    const result = await measurement.measure();
    assert.ok(result.pods.ingress.length > 0);
    assert.ok(result.pods.ztunnel.length > 0);
    for (const value of [
      result.summary.ingress.cpuMillicores.median,
      result.summary.ingress.memoryMiB.median,
      result.summary.ztunnel.cpuMillicores.median,
      result.summary.ztunnel.memoryMiB.median,
      result.load.requestsPerSecond,
    ]) {
      assert.ok(Number.isFinite(value) && value > 0);
    }
    assert.ok(result.latency !== undefined && result.latency.p95Ms > 0);
    assert.ok(result.host !== undefined);
    console.log(JSON.stringify(result, null, 2));
    if (result.rate !== undefined) {
      assert.equal(
        result.rate.status,
        "matched",
        `rate_mismatch: achieved ${result.rate.achievedRequestsPerSecond} req/s against a target of ${result.rate.targetRequestsPerSecond}; not usable as a matched comparison, rerun at a quieter host or a lower ${targetRateVariable}`,
      );
    }
  },
);
