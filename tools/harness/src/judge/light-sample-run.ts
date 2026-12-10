import {
  isPicked,
  measureLightSample,
  type LightSampleMeasure,
} from "./light-sample.js";

export interface SampledMerge {
  readonly pr: number;
  readonly title: string;
  readonly url: string;
  readonly mergedAt: Date;
  readonly ruleBreak: boolean | undefined;
}

export interface SampleReview {
  readonly ruleBreak: boolean;
  readonly findings: readonly string[];
}

export interface SampleBreak {
  readonly pr: number;
  readonly title: string;
  readonly url: string;
  readonly findings: readonly string[];
}

export interface LightSamplePorts {
  readonly merges: () => Promise<readonly SampledMerge[]>;
  readonly review: (pr: number) => Promise<SampleReview>;
  readonly lightPathOn: () => Promise<boolean>;
  readonly openIssue: () => Promise<string | undefined>;
  readonly fileIssue: (
    breaks: readonly SampleBreak[],
    measure: LightSampleMeasure,
  ) => Promise<string>;
  readonly openFlagOff: () => Promise<string | undefined>;
  readonly turnOff: (issueUrl: string) => Promise<string>;
}

export interface LightSampleRun {
  readonly dryRun: boolean;
  readonly pending: readonly SampledMerge[];
  readonly measure: LightSampleMeasure;
  readonly breaks: readonly SampleBreak[];
  readonly issue?: string;
  readonly flagOff?: string;
}

function knownVerdicts(
  merges: readonly SampledMerge[],
  reviews: ReadonlyMap<number, SampleReview>,
): (SampledMerge & { ruleBreak: boolean })[] {
  return merges.flatMap((merge) => {
    const verdict = reviews.get(merge.pr);
    const ruleBreak = verdict?.ruleBreak ?? merge.ruleBreak;
    return ruleBreak === undefined ? [] : [{ ...merge, ruleBreak }];
  });
}

export async function runLightSample(
  ports: LightSamplePorts,
  now: Date,
  dryRun: boolean,
): Promise<LightSampleRun> {
  const merges = await ports.merges();
  const pending = merges.filter(
    (merge) => merge.ruleBreak === undefined && isPicked(merge.pr),
  );
  const reviews = new Map<number, SampleReview>();
  if (!dryRun) {
    for (const merge of pending) {
      reviews.set(merge.pr, await ports.review(merge.pr));
    }
  }
  const known = knownVerdicts(merges, reviews);
  const measure = measureLightSample(
    known.map((merge) => ({
      pr: merge.pr,
      mergedAt: merge.mergedAt,
      ruleBreak: merge.ruleBreak,
    })),
    now,
  );
  const breaks = known
    .filter((merge) => merge.ruleBreak)
    .map((merge) => ({
      pr: merge.pr,
      title: merge.title,
      url: merge.url,
      findings: reviews.get(merge.pr)?.findings ?? [],
    }));
  const run = { dryRun, pending, measure, breaks };
  if (dryRun || !measure.limitPassed || !(await ports.lightPathOn())) {
    return run;
  }
  const issue =
    (await ports.openIssue()) ?? (await ports.fileIssue(breaks, measure));
  const flagOff = (await ports.openFlagOff()) ?? (await ports.turnOff(issue));
  return { ...run, issue, flagOff };
}
