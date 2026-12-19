import type { Environment } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { RegistryPort } from "./bump-checklist-registry-holds-digest.js";
import { askChecklistTool } from "./bump-checklist-tool.js";

const unknownManifest = /MANIFEST_UNKNOWN|manifest unknown/;

export function craneRegistryPort(
  environment: Pick<Environment, "features">,
  runner: Runner,
): RegistryPort {
  return {
    async holdsDigest(reference) {
      const digest = reference.slice(reference.lastIndexOf("@") + 1);
      const answer = await askChecklistTool(
        environment,
        runner,
        "registry-holds-digest",
        {
          command: "crane",
          args: ["digest", reference],
          isNoAnswer: (error) => unknownManifest.test(error.result.stderr),
        },
      );
      return answer.answered && answer.stdout.trim() === digest;
    },
  };
}
