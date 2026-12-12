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

test("a spec file with a valid SLO passes the real Service schema while service-slo-field is on", async () => {
  const f = await repo({
    [`${dir}/leads.json`]: record("leads", { slo }),
    [`${dir}/leads.release.json`]: release("leads"),
  });
  expect((await f.check({ sloFieldOn: true })).errors).toEqual([]);
});

test("an SLO objective of 100 is refused while service-slo-field is on, naming the range", async () => {
  const f = await repo({
    [`${dir}/leads.json`]: record("leads", { slo: { ...slo, objective: 100 } }),
    [`${dir}/leads.release.json`]: release("leads"),
  });
  expect((await f.check({ sloFieldOn: true })).errors).toEqual([
    `${dir}/leads.json: spec.slo.objective must be a percentage above 0 and below 100 (such as 99.9); got 100`,
  ]);
});

test("an SLO without its error query is refused while service-slo-field is on, naming the field and what it is", async () => {
  const withoutErrorQuery = {
    objective: slo.objective,
    totalQuery: slo.totalQuery,
  };
  const f = await repo({
    [`${dir}/leads.json`]: record("leads", { slo: withoutErrorQuery }),
    [`${dir}/leads.release.json`]: release("leads"),
  });
  expect((await f.check({ sloFieldOn: true })).errors).toEqual([
    `${dir}/leads.json: spec.slo.errorQuery is required (the PromQL query of the error series; it selects only the Service's own namespace, <service>--<environment>)`,
  ]);
});

test("an SLO objective of 100 is left to the schema while service-slo-field is off, which refuses the field", async () => {
  const f = await repo({
    [`${dir}/leads.json`]: record("leads", { slo: { ...slo, objective: 100 } }),
    [`${dir}/leads.release.json`]: release("leads"),
  });
  expect((await f.check()).errors).toEqual([
    expect.stringContaining(
      `${dir}/leads.json: spec.slo is not a field of this record`,
    ),
  ]);
});
