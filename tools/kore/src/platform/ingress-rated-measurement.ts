import type { Runner } from "../runtime/index.js";
import { IngressMeasurement } from "./ingress-measurement.js";
import type {
  Measurement,
  MeasurementDeps,
  MeasurementOptions,
} from "./ingress-measurement.js";
import type { HostReader, HostSnapshot } from "./ingress-host.js";
import { PacedRunner } from "./ingress-paced-runner.js";
import { cpuPerRequest, matchRate, pacingPlan } from "./ingress-pacing.js";
import type { RateCheck } from "./ingress-pacing.js";

export type RatedOptions = MeasurementOptions & {
  targetRequestsPerSecond?: number;
};

export interface RatedMeasurementResult extends Omit<Measurement, "method"> {
  method: Measurement["method"] & {
    targetRequestsPerSecond?: number;
    batchSize?: number;
  };
  rate?: RateCheck;
  cpuPerRequest: { ingress?: number; ztunnel?: number };
  host?: { before: HostSnapshot; after: HostSnapshot };
}

export class RatedMeasurement {
  constructor(
    private readonly runner: Runner,
    private readonly loadRunner: Runner,
    private readonly options: RatedOptions,
    private readonly deps: MeasurementDeps,
    private readonly host?: HostReader,
  ) {}

  async measure(): Promise<RatedMeasurementResult> {
    const before = await this.host?.read();
    const result = await this.run();
    const after = await this.host?.read();
    return before === undefined || after === undefined
      ? result
      : { ...result, host: { before, after } };
  }

  private async run(): Promise<RatedMeasurementResult> {
    const target = this.options.targetRequestsPerSecond;
    if (target === undefined) {
      const result = await new IngressMeasurement(
        this.runner,
        this.loadRunner,
        this.options,
        this.deps,
      ).measure();
      return { ...result, cpuPerRequest: this.perRequest(result) };
    }
    const plan = pacingPlan(target, this.options.requestsPerRoute);
    const result = await new IngressMeasurement(
      this.runner,
      new PacedRunner(this.loadRunner, plan.batchSeconds, this.deps),
      { ...this.options, requestsPerRoute: plan.batchSize },
      this.deps,
    ).measure();
    return {
      ...result,
      method: {
        ...result.method,
        targetRequestsPerSecond: target,
        batchSize: plan.batchSize,
      },
      rate: matchRate(target, result.load.requestsPerSecond),
      cpuPerRequest: this.perRequest(result),
    };
  }

  private perRequest(result: Measurement) {
    return cpuPerRequest(
      {
        ingress: result.summary.ingress.cpuMillicores.median,
        ztunnel: result.summary.ztunnel.cpuMillicores.median,
      },
      result.load.requestsPerSecond,
    );
  }
}
