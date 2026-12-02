import {
  commandOf,
  firstPositional,
  scriptOf,
  splitSegments,
} from "../hook/index.js";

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
