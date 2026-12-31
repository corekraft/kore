import { valuesGatedOff } from "./features.js";
import type { Component, Repository } from "./types.js";

export function applicationValues(
  repository: Pick<Repository, "environment">,
  application: string,
): string[] {
  return [...(repository.environment.applicationValues?.[application] ?? [])];
}

export function componentValues(
  repository: Pick<Repository, "environment">,
  component: Component,
): string[] {
  return [
    ...(component.values ?? []),
    ...(repository.environment.componentValues?.[component.name] ?? []),
  ].filter((path) => !valuesGatedOff(repository.environment, component, path));
}
