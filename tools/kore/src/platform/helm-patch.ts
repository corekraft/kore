import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { applyProbePatches } from "./patches.js";
import { helmTemplateArgs, withAbsoluteChart } from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";

function withoutPostRenderer(args: string[]): string[] {
  const at = args.indexOf("--post-renderer");
  return at < 0 ? args : [...args.slice(0, at), ...args.slice(at + 4)];
}

export async function patchFailure(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (!component.patches?.length) {
    return undefined;
  }
  try {
    const input = helmValuesInput(repository, component);
    const { stdout } = await runner.run(
      "helm",
      withAbsoluteChart(
        repository,
        component,
        withoutPostRenderer(helmTemplateArgs(repository, component)),
      ),
      {
        capture: true,
        cwd: repository.root,
        ...(input === undefined ? {} : { input }),
      },
    );
    if (stdout.trim() === "") {
      return undefined;
    }
    applyProbePatches(stdout, component.patches);
    return undefined;
  } catch (error) {
    return error instanceof Error && error.message.startsWith("patch target ")
      ? error.message
      : undefined;
  }
}
