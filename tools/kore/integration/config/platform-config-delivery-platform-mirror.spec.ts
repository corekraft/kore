import assert from "node:assert/strict";
import { test } from "vitest";
import { render } from "./platform-config-delivery-chart-support.js";

const mirror = "ghcr.io/corekraft/kore/mirror";

const postgresqlApplication = (docs: string[]): string => {
  const found = docs.find((doc) =>
    /^kind: Application\n {0}metadata:\n {2}name: kore-postgresql-api$/m.test(
      doc,
    ),
  );
  assert.ok(found, "the PostgreSQL API's Application is rendered");
  return found;
};

test("with a platformMirror the PostgreSQL API's Application takes platform.mirror.repository, so Argo CD renders the mirror the Helm path hands the chart", async () => {
  const docs = await render("--set-string", `platformMirror=${mirror}`);
  assert.match(
    postgresqlApplication(docs),
    /name: "platform\.mirror\.repository"\n\s+value: "ghcr\.io\/corekraft\/kore\/mirror"/,
  );
});

test("without a platformMirror the PostgreSQL API's Application carries no platform.mirror.repository parameter", async () => {
  const docs = await render();
  assert.doesNotMatch(
    postgresqlApplication(docs),
    /platform\.mirror\.repository/,
  );
});
