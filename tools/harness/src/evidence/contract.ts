import { join } from "node:path";
import { cliBuilt, JudgeError, KORE_CLI } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { addCheckout, checkoutDir, removeCheckout } from "./checkout.js";
import { renderOverlay } from "./overlay-render.js";
import { touchedOverlays } from "./overlays.js";
import type { Run } from "./section.js";

export interface ContractInput {
  pr: number;
  root: string;
  head: string;
  mergeBase: string;
  environmentVariables: Readonly<Record<string, string | undefined>>;
}

export async function contractReady(root: string): Promise<void> {
  if (!(await cliBuilt(root))) {
    throw new JudgeError(
      `The contract profile renders each overlay it touches with the built kore CLI, and none is built in ${root} (${KORE_CLI} is missing). Build kore with npm --prefix tools/kore run build, then rerun harness pr evidence.`,
    );
  }
}

export async function contractRuns(
  runner: Runner,
  input: ContractInput,
): Promise<Run[]> {
  const { pr, root, head, mergeBase, environmentVariables } = input;
  const environments = await touchedOverlays(runner, {
    root,
    mergeBase,
    head,
  });
  if (environments.length === 0) {
    return [
      {
        command:
          "kore platform render --offline: no environment overlay touched",
        code: 0,
        output:
          "No environment overlay is touched between the merge base and the head, so no render ran.",
      },
    ];
  }
  const site = { pr, root };
  const baseDir = checkoutDir(site, "render-base-", mergeBase);
  const headDir = checkoutDir(site, "render-head-", head);
  await addCheckout(runner, site, baseDir, mergeBase, "merge base");
  try {
    await addCheckout(runner, site, headDir, head, "head");
    try {
      const runs: Run[] = [];
      for (const environment of environments) {
        runs.push(
          await renderOverlay(runner, {
            pr,
            root,
            environment,
            cli: join(root, KORE_CLI),
            environmentVariables,
            base: { commit: mergeBase, dir: baseDir },
            head: { commit: head, dir: headDir },
          }),
        );
      }
      return runs;
    } finally {
      await removeCheckout(runner, site, headDir);
    }
  } finally {
    await removeCheckout(runner, site, baseDir);
  }
}
