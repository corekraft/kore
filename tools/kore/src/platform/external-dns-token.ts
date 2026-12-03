import type { Component, Repository } from "../config/index.js";
import { externalDnsComponent, isLocalProvider } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  activeTokenConsumers,
  cloudflareTokenChecksumAnnotation,
  cloudflareTokenSecretName,
} from "../security/index.js";

const NOT_FOUND = /NotFound|not found/i;
const sha256Hex = /^[0-9a-f]{64}$/;

const markerLength = 16;

export async function externalDnsSecretVersion(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (component.name !== externalDnsComponent) {
    return undefined;
  }
  const { environment } = repository;
  if (isLocalProvider(environment)) {
    return undefined;
  }
  const consumer = activeTokenConsumers(environment).find(
    (active) => active.name === "external-dns",
  );
  if (consumer === undefined) {
    return undefined;
  }
  const annotation = cloudflareTokenChecksumAnnotation.replaceAll(".", "\\.");
  let checksum: string;
  try {
    ({ stdout: checksum } = await runner.run(
      "kubectl",
      [
        "--context",
        environment.kubeContext,
        "--namespace",
        consumer.namespace,
        "get",
        `secret/${cloudflareTokenSecretName}`,
        "--output",
        `jsonpath={.metadata.annotations.${annotation}}`,
      ],
      { capture: true },
    ));
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return undefined;
    }
    throw error;
  }
  const digest = checksum.trim();
  if (digest === "") {
    return undefined;
  }
  if (!sha256Hex.test(digest)) {
    throw new Error(
      `${cloudflareTokenChecksumAnnotation} on ${consumer.namespace}/${cloudflareTokenSecretName} is not a sha256 digest, so no pod-template marker can be made from it; rerun kore secrets tokens --environment ${environment.name} to apply the token Secret again`,
    );
  }
  return digest.slice(0, markerLength);
}
