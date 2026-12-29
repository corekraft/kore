import type { Reporter } from "vitest/node";

export interface TestCaseLike {
  fullName: string;
  diagnostic(): { duration: number } | undefined;
}

export interface ModuleLike {
  moduleId: string;
  diagnostic(): {
    environmentSetupDuration: number;
    prepareDuration: number;
    setupDuration: number;
    collectDuration: number;
    duration: number;
  };
  children: { allTests(): Iterable<TestCaseLike> };
}

export interface ShardRecord {
  index: number;
  count: number;
}

export interface BudgetReporterOptions {
  outputFile: string;
  workers: number;
  shard?: ShardRecord;
  write: (path: string, text: string) => void;
  remove: (path: string) => void;
  now: () => number;
}

export interface BudgetReport {
  runMs: number;
  workers?: number;
  shard?: ShardRecord;
  files: { name: string; ms: number; tests: { name: string; ms: number }[] }[];
}

export class BudgetReporter implements Reporter {
  private started = 0;

  constructor(private readonly options: BudgetReporterOptions) {}

  onInit(): void {
    this.options.remove(this.options.outputFile);
    this.started = this.options.now();
  }

  onTestRunEnd(modules: ReadonlyArray<ModuleLike>): void {
    const report: BudgetReport = {
      runMs: this.options.now() - this.started,
      workers: this.options.workers,
      ...(this.options.shard === undefined
        ? {}
        : { shard: this.options.shard }),
      files: modules.map((module) => {
        const d = module.diagnostic();
        return {
          name: module.moduleId,
          ms:
            d.environmentSetupDuration +
            d.prepareDuration +
            d.setupDuration +
            d.collectDuration +
            d.duration,
          tests: [...module.children.allTests()].map((t) => ({
            name: t.fullName,
            ms: t.diagnostic()?.duration ?? 0,
          })),
        };
      }),
    };
    this.options.write(this.options.outputFile, JSON.stringify(report));
  }
}
