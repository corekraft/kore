import type { Runner } from "../runtime/index.js";
import { parsePodMetrics, summarizeSamples } from "./ingress-metrics.js";
import type { MeasurementSummary, PodUsage } from "./ingress-metrics.js";
import { summarizeLatency } from "./ingress-metrics.js";
import type { LatencySummary } from "./ingress-metrics.js";
import { countRound, loadArgs, resolveArgs } from "./route-load.js";
import type { LoadRoute } from "./route-load.js";

export const ingressRoutes: readonly LoadRoute[] = [
  { path: "/livez", status: 200 },
  { path: "/readyz", status: 200 },
  { path: "/api", status: 200 },
  { path: "/api/protected", status: 403 },
];

const ztunnel = {
  namespace: "istio-system",
  selector: "app.kubernetes.io/name=ztunnel",
};

export interface MeasurementOptions {
  kubeContext: string;
  gateway: { namespace: string; name: string };
  hostname: string;
  port: number;
  caRoot: string;
  address?: string;
  settleSeconds: number;
  sampleCount: number;
  sampleIntervalSeconds: number;
  requestsPerRoute: number;
  concurrency: number;
  maxLoadAverage: number;
  latencyProbesPerRoute?: number;
  routeSet?: { name: string; routes: readonly LoadRoute[] };
}

export const ingressMeasurementDefaults = {
  settleSeconds: 60,
  sampleCount: 6,
  sampleIntervalSeconds: 20,
  requestsPerRoute: 200,
  concurrency: 4,
  maxLoadAverage: 10,
  latencyProbesPerRoute: 20,
} as const;

export interface Sample {
  loadAverage: number;
  ingress: PodUsage[];
  ztunnel: PodUsage[];
}

export interface Measurement {
  method: {
    gateway: string;
    routes: string[];
    requestsPerRoute: number;
    concurrency: number;
    settleSeconds: number;
    sampleCount: number;
    sampleIntervalSeconds: number;
    routeSet?: string;
  };
  load: { requests: number; elapsedSeconds: number; requestsPerSecond: number };
  loadAverage: { start: number; max: number };
  pods: { ingress: string[]; ztunnel: string[] };
  samples: Sample[];
  summary: { ingress: MeasurementSummary; ztunnel: MeasurementSummary };
  latency?: LatencySummary;
}

export interface MeasurementDeps {
  sleep: (seconds: number) => Promise<void>;
  loadAverage: () => number;
  now: () => number;
}

const gatewayLabel = "gateway.networking.k8s.io/gateway-name";
const tenth = (value: number): number => Math.round(value * 10) / 10;

export class IngressMeasurement {
  private requests = 0;

  constructor(
    private readonly runner: Runner,
    private readonly loadRunner: Runner,
    private readonly options: MeasurementOptions,
    private readonly deps: MeasurementDeps,
  ) {}

  async measure(): Promise<Measurement> {
    const start = this.deps.loadAverage();
    if (start >= this.options.maxLoadAverage) {
      throw new Error(
        `host 1-minute load average ${start} is not below ${this.options.maxLoadAverage}; wait for the host to quiet down and rerun`,
      );
    }
    await this.deps.sleep(this.options.settleSeconds);
    const began = this.deps.now();
    let running = true;
    const loading = this.loadUntil(() => running).then(
      () => undefined,
      (error: unknown) => error,
    );
    const samples: Sample[] = [];
    const probeMilliseconds: number[] = [];
    try {
      for (let index = 0; index < this.options.sampleCount; index++) {
        await this.deps.sleep(this.options.sampleIntervalSeconds);
        samples.push(await this.sample());
        probeMilliseconds.push(...(await this.probeLatency()));
      }
    } finally {
      running = false;
    }
    const loadError = await loading;
    const elapsedSeconds = tenth((this.deps.now() - began) / 1000);
    if (loadError !== undefined) {
      throw this.loadFailure(loadError);
    }
    const names = (pick: (sample: Sample) => PodUsage[]) =>
      [...new Set(samples.flatMap(pick).map((pod) => pod.name))].sort();
    return {
      method: this.method(),
      load: {
        requests: this.requests,
        elapsedSeconds,
        requestsPerSecond: tenth(this.requests / elapsedSeconds),
      },
      loadAverage: {
        start,
        max: Math.max(start, ...samples.map((sample) => sample.loadAverage)),
      },
      pods: {
        ingress: names((sample) => sample.ingress),
        ztunnel: names((sample) => sample.ztunnel),
      },
      samples,
      summary: {
        ingress: summarizeSamples(samples.map((sample) => sample.ingress)),
        ztunnel: summarizeSamples(samples.map((sample) => sample.ztunnel)),
      },
      ...(probeMilliseconds.length > 0
        ? { latency: summarizeLatency(probeMilliseconds) }
        : {}),
    };
  }

  private async probeLatency(): Promise<number[]> {
    const probes = this.options.latencyProbesPerRoute ?? 0;
    const times: number[] = [];
    if (probes <= 0) {
      return times;
    }
    const { hostname, port, caRoot } = this.options;
    for (const route of this.routes()) {
      const { stdout } = await this.loadRunner.run(
        "curl",
        [
          "--silent",
          "--show-error",
          "--output",
          "/dev/null",
          "--write-out",
          "%{time_total}\\n",
          "--connect-timeout",
          "5",
          "--max-time",
          "60",
          "--cacert",
          `${caRoot}/rootCA.pem`,
          ...resolveArgs(this.options),
          `https://${hostname}:${port}${route.path}#[1-${probes}]`,
        ],
        { capture: true },
      );
      for (const line of stdout.split("\n").map((l) => l.trim())) {
        if (line === "") {
          continue;
        }
        const seconds = Number(line);
        if (!Number.isFinite(seconds)) {
          throw new Error(
            `latency probe of ${route.path} returned an unreadable time '${line}'; check that curl reached https://${hostname}:${port}`,
          );
        }
        times.push(Math.round(seconds * 1000 * 10) / 10);
      }
    }
    return times;
  }

  private loadFailure(error: unknown): Error {
    const { hostname, port } = this.options;
    const reason =
      error instanceof Error ? error.message : JSON.stringify(error);
    return new Error(
      `the request load to https://${hostname}:${port} failed: ${reason}; check that kore local up converged and the k3d load balancer maps port ${port}`,
    );
  }

  private method(): Measurement["method"] {
    const { gateway, requestsPerRoute, concurrency, settleSeconds } =
      this.options;
    return {
      gateway: `${gateway.namespace}/${gateway.name}`,
      routes: this.routes().map((route) => route.path),
      requestsPerRoute,
      concurrency,
      settleSeconds,
      sampleCount: this.options.sampleCount,
      sampleIntervalSeconds: this.options.sampleIntervalSeconds,
      ...(this.options.routeSet
        ? { routeSet: this.options.routeSet.name }
        : {}),
    };
  }

  private routes(): readonly LoadRoute[] {
    return this.options.routeSet?.routes ?? ingressRoutes;
  }

  private async sample(): Promise<Sample> {
    const { gateway } = this.options;
    const loadAverage = this.deps.loadAverage();
    const ingress = await this.podMetrics(
      gateway.namespace,
      `${gatewayLabel}=${gateway.name}`,
      "the Gateway's pods run",
    );
    const mesh = await this.podMetrics(
      ztunnel.namespace,
      ztunnel.selector,
      "ztunnel runs",
    );
    return { loadAverage, ingress, ztunnel: mesh };
  }

  private async podMetrics(
    namespace: string,
    selector: string,
    subject: string,
  ): Promise<PodUsage[]> {
    const { stdout } = await this.runner.run(
      "kubectl",
      [
        "--context",
        this.options.kubeContext,
        "get",
        "--raw",
        `/apis/metrics.k8s.io/v1beta1/namespaces/${namespace}/pods?labelSelector=${encodeURIComponent(selector)}`,
      ],
      { capture: true },
    );
    const pods = parsePodMetrics(stdout);
    if (pods.length === 0) {
      throw new Error(
        `no pod metrics for ${selector} in ${namespace}; check that ${subject} and the metrics API (metrics-server) answers`,
      );
    }
    return pods;
  }

  private async loadUntil(running: () => boolean): Promise<void> {
    do {
      for (const route of this.routes()) {
        const { stdout } = await this.loadRunner.run(
          "curl",
          loadArgs(this.options, route.path),
          { capture: true },
        );
        this.checkRound(route, stdout);
        if (!running()) {
          return;
        }
      }
    } while (running());
  }

  private checkRound(route: LoadRoute, stdout: string): void {
    this.requests += countRound(route, stdout, this.options.requestsPerRoute);
  }
}
