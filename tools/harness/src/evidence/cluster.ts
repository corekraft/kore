// Refuses a command that reaches a cluster, before `pr evidence` runs anything (ADR 0195).
import {
  commandOf,
  firstPositional,
  scriptOf,
  splitSegments,
} from "../hook/index.js";

/** The commands that reach a cluster by name, whatever their arguments. */
export const CLUSTER_TOOLS: ReadonlySet<string> = new Set([
  "k3d",
  "kind",
  "minikube",
  "kubectl",
  "helm",
  "helmfile",
  "tofu",
  "terraform",
  "flux",
  "argocd",
]);

/**
 * Whether a command, or a script a shell runs with -c, names a command that reaches a
 * cluster. `kore local` reaches one whatever its subcommand, so every `kore local` is refused.
 */
export function reachesCluster(command: string): boolean {
  return splitSegments(command).some((segment) => {
    const { name, args } = commandOf(segment);
    if (
      CLUSTER_TOOLS.has(name) ||
      (name === "kore" && firstPositional(args) === "local")
    ) {
      return true;
    }
    const script = scriptOf(segment);
    return script !== undefined && reachesCluster(script);
  });
}
