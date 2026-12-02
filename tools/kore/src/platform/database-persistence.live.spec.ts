import test from "node:test";
import { assertExpectedCluster } from "../cluster/index.js";
import { loadRepository } from "../config/index.js";
import { findRoot } from "../config/index.js";
import { ProcessRunner, liveEnvironment } from "../runtime/index.js";
import { assertDatabasePersistence } from "./platform.database.live.spec.js";

test(
  "the reference database keeps its data across the loss of its primary pod",
  {
    concurrency: false,
    skip:
      process.env.KORE_RUN_LIVE !== "1"
        ? "set KORE_RUN_LIVE=1 to opt into a live local profile"
        : false,
    timeout: 20 * 60 * 1000,
  },
  async () => {
    const repository = await loadRepository(
      liveEnvironment(),
      await findRoot(),
    );
    const runner = new ProcessRunner();
    await assertExpectedCluster(repository, runner);
    await assertDatabasePersistence(repository, runner);
  },
);
