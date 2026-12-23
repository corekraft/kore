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
  const policies = output
    .split(/^---$/m)
    .filter(
      (document) =>
        /^kind: AgentgatewayPolicy$/m.test(document) &&
        document.includes("name: flag-service"),
    );
  expect(policies).toHaveLength(1);
  expect(policies[0]).toContain("jwtAuthentication");
  expect(policies[0]).toMatch(/mode: Strict/);
});
