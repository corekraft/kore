import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { withFailFast } from "./fail-fast.js";

export function watchRuns(
  repository: Repository,
  runner: Runner,
): <T>(
  component: Component,
  run: (guarded: Runner) => Promise<T>,
) => Promise<T> {
  return <T>(component: Component, run: (guarded: Runner) => Promise<T>) =>
    withFailFast(repository, runner, component, run);
}
