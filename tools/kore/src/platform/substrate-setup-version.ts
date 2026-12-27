import { createHash } from "node:crypto";
import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const serviceRelease = "kore-agent-runtime";
const namespace = "agent-runtime-substrate-setup";
const configMap = "substrate-setup";
const markerLength = 16;

export async function substrateSetupVersion(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (component.name !== serviceRelease) {
    return undefined;
  }
  const at = [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    namespace,
  ];
  let template: string;
  try {
    ({ stdout: template } = await runner.run(
      "kubectl",
      [
        ...at,
        "get",
        `configmap/${configMap}`,
        "--ignore-not-found",
        "--output",
        "jsonpath={.data.actor-template\\.json}",
      ],
      { capture: true },
    ));
  } catch (error) {
    throw new Error(
      `Cannot read ConfigMap ${namespace}/${configMap}, which says if the actor template of ${serviceRelease} changed: ${error instanceof Error ? error.message : String(error)}. Run \`kubectl ${at.join(" ")} get configmap ${configMap}\` to see the cause, then rerun.`,
    );
  }
  return template.trim() === ""
    ? undefined
    : createHash("sha256")
        .update(template)
        .digest("hex")
        .slice(0, markerLength);
}
