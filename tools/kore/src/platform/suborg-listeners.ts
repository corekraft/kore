import type { Component, Repository } from "../config/index.js";
import { platformChartArgs } from "./platform-chart-args.js";

const certificateRelease = "kore-local-tls";

function handedListeners(
  repository: Repository,
  component: Component,
): boolean {
  return platformChartArgs(repository, component).some((arg) =>
    arg.startsWith("suborgListeners."),
  );
}

export function suborgListenersValueText(
  repository: Repository,
  component: Component,
  domain: string,
): string | undefined {
  return handedListeners(repository, component)
    ? JSON.stringify({
        suborgListeners: { names: repository.suborgs ?? [], domain },
      })
    : undefined;
}

export function suborgListenerCertificates(
  repository: Repository,
  component: Component,
): string[] {
  return component.name === certificateRelease &&
    handedListeners(repository, component)
    ? (repository.suborgs ?? []).map(
        (name) => `certificate/suborg-listener-${name}`,
      )
    : [];
}
