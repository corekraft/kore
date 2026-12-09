import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { readinessFailure, retryBudget } from "../../src/testing/index.js";

const timedOut =
  "error: timed out waiting for the condition on customresourcedefinitions/fakes.example.io";

async function subject(failures: string[]) {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    ({ kind }) => kind === "helm",
  )!;
  const timeouts: string[] = [];
  const runner: Runner = {
    async run(_command, args) {
      const bound = args.find((arg) => arg.startsWith("--timeout="));
      timeouts.push(bound ?? "");
      const failure = failures[timeouts.length - 1];
      if (failure !== undefined) {
        throw new Error(failure);
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  return {
    repository,
    runner,
    timeouts,
    component: { ...component, readiness: [], ownsCRDs: ["fakes.example.io"] },
  };
}

test("a status wait that times out once is retried with a longer bound and then passes", async () => {
  const { repository, runner, component, timeouts } = await subject([timedOut]);

  assert.equal(
    await readinessFailure(repository, runner, component),
    undefined,
  );
  assert.deepEqual(timeouts, ["--timeout=3s", "--timeout=15s"]);
});

test("a status wait that keeps timing out reports the resource after exactly one retry", async () => {
  const { repository, runner, component, timeouts } = await subject([
    timedOut,
    timedOut,
    timedOut,
  ]);

  const failure = await readinessFailure(repository, runner, component);

  assert.match(
    failure ?? "",
    /crd\/fakes\.example\.io not ready \(Established\)/,
  );
  assert.equal(timeouts.length, 2);
});

test("an error that is not a timeout is not retried", async () => {
  const { repository, runner, component, timeouts } = await subject([
    "error: the condition Established is not available on this resource",
  ]);

  const failure = await readinessFailure(repository, runner, component);

  assert.match(failure ?? "", /not available/);
  assert.equal(timeouts.length, 1);
});

test("a healthy status check stays at the short bound with one call", async () => {
  const { repository, runner, component, timeouts } = await subject([]);

  assert.equal(
    await readinessFailure(repository, runner, component),
    undefined,
  );
  assert.deepEqual(timeouts, ["--timeout=3s"]);
});

test("one status run spends at most six failed retries at the 15s bound, however many components are not ready", async () => {
  const { repository, runner, component, timeouts } = await subject(
    Array<string>(20).fill(timedOut),
  );
  const budget = retryBudget();

  for (let i = 0; i < 10; i++) {
    const failure = await readinessFailure(
      repository,
      runner,
      component,
      budget,
    );
    assert.match(failure ?? "", /not ready/);
  }

  assert.equal(timeouts.filter((t) => t === "--timeout=15s").length, 6);
  assert.equal(budget.failedRetries, 6);
});

test("a not-ready Deployment costs 3s plus one 15s retry on each status call while the run is under the cap", async () => {
  const { repository, runner, component, timeouts } = await subject(
    Array<string>(20).fill(timedOut),
  );
  const budget = retryBudget();
  const deployment = {
    ...component,
    readiness: ["deployment/web"],
    ownsCRDs: [],
  };

  for (let i = 0; i < 4; i++) {
    await readinessFailure(repository, runner, deployment, budget);
  }

  assert.deepEqual(timeouts, [
    "--timeout=3s",
    "--timeout=15s",
    "--timeout=3s",
    "--timeout=15s",
    "--timeout=3s",
    "--timeout=15s",
    "--timeout=3s",
    "--timeout=15s",
  ]);
});

test("a slow but ready component does not count against the retry budget", async () => {
  const { repository, runner, component, timeouts } = await subject([timedOut]);
  const budget = retryBudget();

  assert.equal(
    await readinessFailure(repository, runner, component, budget),
    undefined,
  );
  assert.equal(budget.failedRetries, 0);
  assert.deepEqual(timeouts, ["--timeout=3s", "--timeout=15s"]);
});

test("a ready-but-slow component after a broken one still gets its own retry while the run is under the cap", async () => {
  const { repository, runner, component, timeouts } = await subject([
    timedOut,
    timedOut,
    timedOut,
  ]);
  const budget = retryBudget();

  await readinessFailure(repository, runner, component, budget);
  assert.equal(budget.failedRetries, 1);
  assert.equal(
    await readinessFailure(repository, runner, component, budget),
    undefined,
  );

  assert.deepEqual(timeouts, [
    "--timeout=3s",
    "--timeout=15s",
    "--timeout=3s",
    "--timeout=15s",
  ]);
});
