export interface ShardedPackage {
  shardJobs: readonly [string, string];
  mergeJob: string;
  task: string;
}

export const SHARDED_PACKAGES = new Map<string, ShardedPackage>([
  [
    "tools/harness",
    {
      shardJobs: ["unit-harness-shard-1", "unit-harness-shard-2"],
      mergeJob: "unit-harness-merge",
      task: "harness-test-sharded",
    },
  ],
  [
    "tools/kore",
    {
      shardJobs: ["unit-kore-shard-1", "unit-kore-shard-2"],
      mergeJob: "unit-kore",
      task: "test-kore-sharded",
    },
  ],
]);
