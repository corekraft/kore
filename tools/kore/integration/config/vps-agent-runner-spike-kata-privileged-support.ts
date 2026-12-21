import assert from "node:assert/strict";
import { parseAllDocuments } from "yaml";
import {
  ROLE,
  commandOf,
  renderTemplate,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

export const PRIV_FLAG = "agent_runner_spike_kata_privileged";
export const PRIV_GUARD = `${PRIV_FLAG} | bool`;
export const APPLY_NAME = "kata-privileged.yaml";
export const UNDO_NAME = "kata-privileged-undo.yaml";
export const APPLY_FILE = `${ROLE}/tasks/${APPLY_NAME}`;
export const UNDO_FILE = `${ROLE}/tasks/${UNDO_NAME}`;
export const POLICY_TEMPLATE = `${ROLE}/templates/kata-privileged-policy.yaml.j2`;
export const NAMESPACE_TEMPLATE = `${ROLE}/templates/kata-privileged-namespace.yaml.j2`;
export const ACCESS_TEMPLATE = `${ROLE}/templates/spike-access.yaml.j2`;
export const RUNTIME_CLASS = "kata-qemu-runtime-rs";
export const PRIVILEGED_LABEL = "pod-security.kubernetes.io/enforce";
export const NAME_LABEL = "kubernetes.io/metadata.name";
export const POLICY_KIND = "ValidatingAdmissionPolicy";
export const BINDING_KIND = "ValidatingAdmissionPolicyBinding";
export const REMOVAL_CONDITIONS = [
  "agent_runner_spike_access_remove | bool and not (agent_runner_spike_access | bool)",
  `not (${PRIV_GUARD})`,
];
export const K3S_EXISTS = "spike_kata_privileged_k3s_binary.stat.exists";

interface Metadata {
  readonly name: string;
  readonly namespace?: string;
  readonly labels?: Record<string, string>;
}

interface ResourceRule {
  readonly operations?: readonly string[];
  readonly resources?: readonly string[];
}

export interface Validation {
  readonly expression: string;
  readonly message?: string;
}

export interface KubeObject {
  readonly kind: string;
  readonly metadata: Metadata;
  readonly spec?: {
    readonly failurePolicy?: string;
    readonly policyName?: string;
    readonly validationActions?: readonly string[];
    readonly matchConstraints?: {
      readonly resourceRules?: readonly ResourceRule[];
    };
    readonly matchResources?: {
      readonly namespaceSelector?: {
        readonly matchLabels?: Record<string, string>;
      };
    };
    readonly validations?: readonly Validation[];
  };
  readonly roleRef?: { readonly kind: string; readonly name: string };
  readonly subjects?: readonly {
    readonly kind: string;
    readonly name: string;
    readonly namespace?: string;
  }[];
}

export async function readObjects(file: string): Promise<KubeObject[]> {
  const text = await renderTemplate(file);
  return parseAllDocuments(text).map((document) => {
    const value: unknown = document.toJS();
    assert.ok(
      value !== null && typeof value === "object",
      `${file} must hold only YAML mappings, one for each Kubernetes object`,
    );
    return value as KubeObject;
  });
}

export function pickObject(
  objects: readonly KubeObject[],
  kind: string,
  file: string,
): KubeObject {
  const found = objects.find((object) => object.kind === kind);
  assert.ok(found, `${file} needs one object of the kind ${kind}`);
  return found;
}

export function validationOf(policy: KubeObject, fragment: string): Validation {
  const found = (policy.spec?.validations ?? []).find((validation) =>
    validation.expression.includes(fragment),
  );
  assert.ok(
    found,
    `the policy needs one validation whose expression holds ${fragment}`,
  );
  return found;
}

export function findCommand(
  tasks: readonly Task[],
  start: string,
  stdin?: string,
): Task {
  const found = tasks.find(
    (task) =>
      commandOf(task).startsWith(start) &&
      (stdin === undefined ||
        (task["ansible.builtin.command"]?.stdin ?? "").includes(stdin)),
  );
  assert.ok(
    found,
    `the tasks need one command task that starts with ${start}${stdin === undefined ? "" : ` and reads ${stdin}`}`,
  );
  return found;
}
