export interface QuietHostOptions {
  maxLoadAverage: number;
  maxPolls: number;
  pollIntervalSeconds: number;
}

export interface QuietHostDeps {
  sleep: (seconds: number) => Promise<void>;
  loadAverage: () => number;
}

export async function waitForQuietHost(
  deps: QuietHostDeps,
  { maxLoadAverage, maxPolls, pollIntervalSeconds }: QuietHostOptions,
): Promise<number> {
  for (let poll = 1; ; poll++) {
    const loadAverage = deps.loadAverage();
    if (loadAverage < maxLoadAverage) {
      return loadAverage;
    }
    if (poll >= maxPolls) {
      throw new Error(
        `host 1-minute load average ${loadAverage} did not fall below ${maxLoadAverage} within ${maxPolls * pollIntervalSeconds} seconds; wait for the host to quiet down and rerun`,
      );
    }
    await deps.sleep(pollIntervalSeconds);
  }
}
