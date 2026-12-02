import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  activeTokenConsumers,
  cloudflareTokenSecretName,
} from "../security/index.js";

const issuerComponent = "kore-local-tls";
const NOT_FOUND = /NotFound|not found/i;

export async function assertAcmeTokenSecret(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  if (component.name !== issuerComponent) {
    return;
  }
  const { environment } = repository;
  const consumer = activeTokenConsumers(environment).find(
    (active) => active.name === "acme-dns01",
  );
  if (consumer === undefined) {
    return;
  }
  try {
    await runner.run(
      "kubectl",
      [
        "--context",
        environment.kubeContext,
        "--namespace",
        consumer.namespace,
        "get",
        `secret/${cloudflareTokenSecretName}`,
        "--output",
        "name",
      ],
      { capture: true },
    );
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      throw new Error(
        `${consumer.namespace}/${cloudflareTokenSecretName} is not applied, so the acme-dns01 issuers cannot solve DNS-01; create infra/environments/${environment.name}/secrets/${consumer.document} with sops, then run kore secrets tokens --environment ${environment.name}`,
      );
    }
    throw error;
  }
}
