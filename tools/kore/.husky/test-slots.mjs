import { availableParallelism, loadavg } from "node:os";
import { testWorkers } from "./test-workers.mjs";

export function slotCount({
  env = process.env,
  cores = availableParallelism(),
  load = loadavg()[0] ?? 0,
} = {}) {
  const override = env.KORE_TEST_SLOTS;
  if (override !== undefined && override !== "") {
    if (!/^[1-9][0-9]*$/.test(override)) {
      throw new Error(
        `KORE_TEST_SLOTS must be a positive whole number, got "${override}"; unset it to size the slots from the cores and load`,
      );
    }
    return Number(override);
  }
  const workers = testWorkers(env);
  return Math.max(
    1,
    Math.min(Math.floor(cores / workers), Math.floor((cores - load) / workers)),
  );
}
