import { describe, expect, it } from "vitest";
import {
  absolute,
  featureHelmArgs,
  loadRepository,
} from "../../src/config/index.js";
import { helmTemplateArgs, helmUpgradeArgs } from "../../src/platform/index.js";

const NAME = "kore-observability-config";
const ENVIRONMENTS = ["local", "vps"] as const;

async function installOf(environment: (typeof ENVIRONMENTS)[number]) {
  const repository = await loadRepository(environment);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === NAME,
  );
  if (component === undefined) {
    throw new Error(`The catalog has no component named ${NAME}.`);
  }
  return { repository, component };
}

describe("the identity check proves a values move only while kore gives this chart nothing but its catalog layers and the features set", () => {
  it.each(ENVIRONMENTS)(
    "renders %s with the catalog layers, then the features set, and no other argument",
    async (environment) => {
      const { repository, component } = await installOf(environment);
      const args = helmTemplateArgs(repository, component);
      const afterCrds = args.slice(args.indexOf("--include-crds") + 1);
      const layers = (component.values ?? []).flatMap((layer) => [
        "--values",
        absolute(repository, layer),
      ]);
      expect(afterCrds).toEqual([
        ...layers,
        ...featureHelmArgs(repository.environment),
      ]);
    },
  );

  it.each(ENVIRONMENTS)(
    "installs %s with the same chart arguments as it renders",
    async (environment) => {
      const { repository, component } = await installOf(environment);
      const rendered = helmTemplateArgs(repository, component);
      const installed = helmUpgradeArgs(repository, component);
      const tail = rendered.slice(rendered.indexOf("--include-crds") + 1);
      expect(installed.slice(-tail.length)).toEqual(tail);
    },
  );
});
