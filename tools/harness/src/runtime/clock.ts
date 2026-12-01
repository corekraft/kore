export interface Clock {
  now(): Date;
  /**
   * Resolves after `ms` milliseconds; fakes advance their own time instead. With `unref`, a pending sleep does not hold
   * the process open, so a caller that may stop waiting (#2874) lets the process exit without it.
   */
  sleep(ms: number, options?: { unref?: boolean }): Promise<void>;
}

export const systemClock: Clock = {
  now: () => new Date(),
  sleep: (ms, options) =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      if (options?.unref === true) {
        timer.unref();
      }
    }),
};

/** The calendar day of `date` in the local time zone, as YYYY-MM-DD. */
export function localDate(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
