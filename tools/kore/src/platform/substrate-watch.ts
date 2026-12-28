import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { withFailFast } from "./fail-fast.js";

export type WatchOptions = NonNullable<Parameters<typeof withFailFast>[4]>;

export type WatchRuns = <T>(
  component: Component,
  run: (guarded: Runner) => Promise<T>,
) => Promise<T>;

export function watchRuns(
  repository: Repository,
  runner: Runner,
  options: WatchOptions = {},
): WatchRuns {
  return <T>(component: Component, run: (guarded: Runner) => Promise<T>) =>
    withFailFast(repository, runner, component, run, options);
}
