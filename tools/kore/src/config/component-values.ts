import { valuesGatedOff } from "./features.js";
import type { Component, Repository } from "./types.js";

export function componentValues(
  repository: Pick<Repository, "environment">,
  component: Component,
): string[] {
  return [
    ...(component.values ?? []),
    ...(repository.environment.componentValues?.[component.name] ?? []),
  ].filter((path) => !valuesGatedOff(repository.environment, component, path));
}
