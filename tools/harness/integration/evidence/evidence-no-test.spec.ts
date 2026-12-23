import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { renderPrBody } from "../../src/judge/index.js";
import {
  FakeGh,
  PR,
  RepoRunner,
  depsFor,
  makeFixture,
} from "./pr-evidence-support.js";

const specFile = fileURLToPath(import.meta.url);
const harness = resolve(dirname(specFile), "../..");
const SCRIPT = resolve(harness, "../kore/.husky/test-related.mjs");
const UNIT_SPEC = resolve(harness, "src/evidence/output.spec.ts");
const TWO_TYPECHECKED_RUNS_MS = 300_000;

async function evidenceOfTestRelated(spec: string) {
  const fixture = await makeFixture();
  const gh = new FakeGh({
    head: fixture.head,
    base: fixture.base,
    labels: ["shape:decision"],
    body: renderPrBody({
      body: "Greet the world.",
      pattern: "no-behaviour-change",
      issue: 2201,
    }).body,
  });
  const command = `node ${SCRIPT} ${spec}`;
  const err: string[] = [];
  try {
    const code = await run(
      ["pr", "evidence", String(PR), "--run", command],
      depsFor(new RepoRunner(gh), fixture, [], err),
    );
    const state = gh.statuses.at(-1)?.state;
    return { command, code, state, errors: err.join(""), body: gh.body };
  } finally {
    fixture.remove();
  }
}

it(
  "reports an integration spec that test-related itself exits 0 on, names both commands, and says nothing of a unit spec",
  async () => {
    const integration = await evidenceOfTestRelated(specFile);
    const unit = await evidenceOfTestRelated(UNIT_SPEC);

    expect(integration.body).toContain(`\`${integration.command}\` exits 0`);
    expect([integration.code, integration.state]).toEqual([0, "success"]);
    expect(integration.errors).toContain(
      `Ran no test (report only): \`${integration.command}\` ran no test`,
    );
    expect(integration.errors).toContain(
      `npm --prefix ${harness} run test:integration -- integration/evidence/evidence-no-test.spec.ts`,
    );
    expect([unit.code, unit.state, unit.errors]).toEqual([0, "success", ""]);
  },
  TWO_TYPECHECKED_RUNS_MS,
);
