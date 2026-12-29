import type { Component, Repository } from "../config/index.js";

export function deliveryReleaseValues(
  repository: Repository,
  component: Component,
): Record<string, string[]> | undefined {
  return component.name === "kore-config-delivery"
    ? repository.chartDelivery?.releaseValues
    : undefined;
}

export function helmValuesInput(
  repository: Repository,
  component: Component,
  extraValues?: string,
): string | undefined {
  const releaseValues = deliveryReleaseValues(repository, component);
  if (releaseValues === undefined) {
    return extraValues;
  }
  if (extraValues === undefined) {
    return JSON.stringify({ releaseValues });
  }
  const separator = extraValues.endsWith("\n") ? "" : "\n";
  return `${extraValues}${separator}releaseValues: ${JSON.stringify(releaseValues)}\n`;
}
