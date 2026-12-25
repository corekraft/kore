import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  digest,
  rendered,
  withService,
} from "./agent-runtime-component-support.js";

test("on kore-nonprod the service sets no OpenTelemetry exporter endpoint", async () => {
  const repository = withService(await loadRepository("nonprod"));

  const manifests = await rendered(
    repository,
    "kore-agent-runtime",
    "--set",
    `image.digest=${digest}`,
  );

  expect(JSON.stringify(manifests)).not.toMatch(
    /OTEL_EXPORTER|otel\.exporter/,
  );
});
