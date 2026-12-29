import type { Repository } from "../config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  withAbsoluteChart,
} from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";
import { catalogComponent } from "./substrate-apply.js";
import { goldenBuildNeeded, kubectlGoldenMarker } from "./substrate-golden.js";
import type { ClusterReads } from "./substrate-cluster.js";
import { substrateRelease } from "./substrate-settings.js";
import {
  renderedSubstrate,
  type RenderedSubstrate,
} from "./substrate-template.js";

export interface PlannedGoldenBuild {
  rendered: RenderedSubstrate;
  needed: boolean;
}

export async function plannedGoldenBuild(
  repository: Repository,
  reads: ClusterReads,
): Promise<PlannedGoldenBuild> {
  const rendered = await renderSubstrate(repository, reads);
  const needed = goldenBuildNeeded(
    await kubectlGoldenMarker(reads),
    rendered.templateName,
  );
  return { rendered, needed };
}

async function renderSubstrate(
  repository: Repository,
  reads: ClusterReads,
): Promise<RenderedSubstrate> {
  const component = catalogComponent(repository, substrateRelease);
  const input = helmValuesInput(repository, component);
  const { stdout } = await reads.runner.run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    {
      capture: true,
      cwd: repository.root,
      ...envOption(helmEnv(repository, component)),
      ...(input === undefined ? {} : { input }),
    },
  );
  return await renderedSubstrate(stdout);
}
