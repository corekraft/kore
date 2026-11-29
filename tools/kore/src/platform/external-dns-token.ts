import type { Component, Repository } from "../config/index.js";
import { externalDnsComponent, isLocalProvider } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  activeTokenConsumers,
  cloudflareTokenChecksumAnnotation,
  cloudflareTokenSecretName,
} from "../security/index.js";

// Docs: docs/decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md

const NOT_FOUND = /NotFound|not found/i;
const sha256Hex = /^[0-9a-f]{64}$/;

/** Hex characters of the document checksum the pod-template marker carries (ADR 0075). */
const markerLength = 16;

/**
 * The token version external-dns's Helm release takes as its pod-template
 * marker (ADR 0075): the first 16 hex characters of the document checksum that
 * the live token Secret records. Helm then rolls the pod when a rotation changes
 * the checksum, so no restart runs beside Helm. Read-only, and the read asks for
 * the annotation alone, so the token value never leaves the cluster.
 *
 * Undefined, which adds no marker, for any component but external-dns, for a
 * local environment (it applies no token Secret), with the external-dns flag
 * off, for a Secret that is absent (the first apply) and for one with no
 * checksum annotation. A checksum that is not a sha256 digest is refused, naming
 * the fix. Any other read failure, an unreachable cluster included, is rethrown.
 */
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
