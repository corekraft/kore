export interface Clock {
  now(): Date;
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

export function localDate(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
