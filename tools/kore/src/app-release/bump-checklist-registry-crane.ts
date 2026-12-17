import type { Runner } from "../runtime/index.js";
import type { RegistryPort } from "./bump-checklist-registry-holds-digest.js";
import { askChecklistTool } from "./bump-checklist-tool.js";

const unknownManifest = /MANIFEST_UNKNOWN|manifest unknown/;

export function craneRegistryPort(runner: Runner): RegistryPort {
  return {
    async holdsDigest(reference) {
      const digest = reference.slice(reference.lastIndexOf("@") + 1);
      const answer = await askChecklistTool(
        runner,
        "registry-holds-digest",
        "crane",
        ["digest", reference],
        (error) => unknownManifest.test(error.result.stderr),
      );
      return answer.answered && answer.stdout.trim() === digest;
    },
  };
}
