import { valuesGatedOff } from "./features.js";
import type { Component, Repository } from "./types.js";

export function componentValues(
  repository: Repository,
  component: Component,
): string[] {
  return [
    ...(component.values ?? []),
    ...(repository.environment.componentValues?.[component.name] ?? []),
  ].filter((path) => !valuesGatedOff(repository.environment, component, path));
}
