// The contract profile's render: every environment overlay a change touches, rendered byte for byte at the merge base and at the head (ADR 0195, plan 18).
import { join } from "node:path";
import { cliBuilt, JudgeError, KORE_CLI } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { addCheckout, checkoutDir, removeCheckout } from "./checkout.js";
import { renderOverlay } from "./overlay-render.js";
import { touchedOverlays } from "./overlays.js";
import type { Run } from "./section.js";

/** What a contract's render needs: the pull request, its head and merge base, and the environment its renders run in. */
export interface ContractInput {
  pr: number;
  /** The repository root the evidence runs from; its built kore CLI renders each checkout. */
  root: string;
  head: string;
  mergeBase: string;
  environmentVariables: Readonly<Record<string, string | undefined>>;
}

/**
 * Refuses, before anything runs, a contract whose renders cannot run: the kore CLI is not built in
 * the checkout the evidence runs from. The build is the judge's, as the hostname claims use it.
 */
export async function contractReady(root: string): Promise<void> {
  if (!(await cliBuilt(root))) {
    throw new JudgeError(
      `The contract profile renders each overlay it touches with the built kore CLI, and none is built in ${root} (${KORE_CLI} is missing). Build kore with npm --prefix tools/kore run build, then rerun harness pr evidence.`,
    );
  }
}

/**
 * The Run parts a contract adds: one per environment overlay the change touches, each rendered at
 * the merge base and at the head in a checkout of each. A change that touches no overlay renders
 * nothing and says so, since there is no overlay whose bytes could differ.
 */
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
