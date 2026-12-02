const DEFAULT_WORKERS = 2;

export function testWorkers(env = process.env) {
  const override = env.KORE_TEST_WORKERS;
  if (override === undefined) {
    return DEFAULT_WORKERS;
  }
  if (!/^[1-9][0-9]*$/.test(override)) {
    throw new Error(
      `KORE_TEST_WORKERS must be a positive whole number, got "${override}"; unset it to use the default of two`,
    );
  }
  return Number(override);
}
