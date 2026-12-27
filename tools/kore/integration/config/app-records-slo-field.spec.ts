import { afterEach, expect, test } from "vitest";
import {
  dir,
  fixture,
  record,
  release,
  type Fixture,
} from "./app-records-support.js";

const made: Fixture[] = [];

async function repo(...args: Parameters<typeof fixture>): Promise<Fixture> {
  const created = await fixture(...args);
  made.push(created);
  return created;
}

afterEach(async () => {
  for (const created of made.splice(0)) {
    await created.remove();
  }
});

const slo = {
  objective: 99.9,
  errorQuery:
    'sum(rate(http_requests_total{namespace="leads--local",code=~"5.."}[5m]))',
  totalQuery: 'sum(rate(http_requests_total{namespace="leads--local"}[5m]))',
};

const files = {
  [`${dir}/leads.json`]: record("leads", { slo }),
  [`${dir}/leads.release.json`]: release("leads"),
};

test("a spec file with a valid slo passes the real Service schema while service-slo-field is on", async () => {
  const f = await repo(files);
  expect((await f.check({ sloFieldOn: true })).errors).toEqual([]);
});

test("a spec file with a valid slo is refused while service-slo-field is off, because the schema has no slo", async () => {
  const f = await repo(files);
  expect((await f.check({ sloFieldOn: false })).errors).toEqual([
    `${dir}/leads.json: spec.slo is not a field of this record; the fields here are organization, environments, domain, repository, path, components, soak, migration, gateway, databases, hostnames, backup, allowFrom, secrets`,
  ]);
});
