import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import {
  loadRepository,
  type Repository,
} from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const noTokenRequest =
  "[Capability request: a gateway rule refuses a call with no token on the flag service route](https://github.com/corekraft/kore/issues/8801)";

function render(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, helmTemplateArgs(repository, component)),
    { cwd: repository.root, encoding: "utf8" },
  );
}

test.skip(`${noTokenRequest}, once its request lands`, async () => {
  const repository = await loadRepository("nonprod");
  const output = render({
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "flag-service-gateway-route": true,
      },
    },
  });
  const documents = output.split(/^---$/m);
  const route = documents.find(
    (document) =>
      /^kind: HTTPRoute$/m.test(document) &&
      /^  name: flag-service$/m.test(document),
  );
  expect(route).toBeDefined();
  const hasBackend = /backendRefs:/.test(route!);
  if (hasBackend) {
    const tokenRule = documents.filter(
      (document) =>
        !/^kind: HTTPRoute$/m.test(document) &&
        document.includes("flag-service") &&
        /token/i.test(document),
    );
    expect(tokenRule.length).toBeGreaterThan(0);
  }
});
