import assert from "node:assert/strict";
import { test } from "vitest";
import {
  renderDelivery,
  withFlags,
} from "../platform-config-delivery-project-support.js";

const postgresqlApplication = (docs: string[]): string => {
  const found = docs.find((doc) =>
    /^kind: Application\n {0}metadata:\n {2}name: kore-postgresql-api$/m.test(
      doc,
    ),
  );
  assert.ok(found, "the PostgreSQL API's Application is rendered");
  return found;
};

test("with dynamic-ddl-credential on the PostgreSQL API's Application takes the dynamicDdlCredential parameter, so Argo CD renders the DDL credential the Helm path renders", async () => {
  const { docs } = await renderDelivery(await withFlags(true));
  assert.match(
    postgresqlApplication(docs),
    /name: "dynamicDdlCredential"\n\s+value: "true"/,
  );
});

test("with dynamic-ddl-credential off the PostgreSQL API's Application carries no dynamicDdlCredential parameter", async () => {
  const { docs } = await renderDelivery(await withFlags(false));
  assert.doesNotMatch(postgresqlApplication(docs), /dynamicDdlCredential/);
});
