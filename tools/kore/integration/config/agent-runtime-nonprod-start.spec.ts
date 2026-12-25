import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  digest,
  rendered,
  withService,
} from "./agent-runtime-component-support.js";

interface PodTemplate {
  template: {
    spec: { containers: { startupProbe?: unknown; resources: unknown }[] };
  };
}

test("on kore-nonprod the service has 180 seconds to start and limits of 2 CPUs and 768Mi", async () => {
  const repository = withService(await loadRepository("nonprod"));

  const manifests = await rendered(
    repository,
    "kore-agent-runtime",
    "--set",
    `image.digest=${digest}`,
  );

  const deployment = manifests.find(({ kind }) => kind === "Deployment");
  const app = (deployment?.spec as PodTemplate | undefined)?.template.spec
    .containers[0];
  expect(app?.startupProbe).toEqual({
    httpGet: {
      path: "/actuator/health/liveness",
      port: "http",
      scheme: "HTTPS",
    },
    periodSeconds: 5,
    failureThreshold: 36,
  });
  expect(app?.resources).toEqual({
    requests: { cpu: "25m", memory: "256Mi" },
    limits: { cpu: "2", memory: "768Mi" },
  });
});
