import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { gatewayNodePortProblems } from "../../src/platform/preflight-gateway-node-port.js";
import { render } from "./gateway-service-support.js";

function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "host-published-ports": on,
      },
    },
  };
}

test("the vps overlay values leave the internal Gateway node port unset, so the chart default waits on the flag", async () => {
  const repository = await loadRepository("vps");
  const file =
    repository.environment.componentValues!["kore-platform-config"]![0]!;
  const values = JSON.parse(
    await readFile(join(repository.root, file), "utf8"),
  ) as { gateway: { hostPublished?: unknown } };
  assert.equal(values.gateway.hostPublished, undefined);
});

test("flag off: the vps preflight refuses nothing, because the overlay carries no node port", async () => {
  assert.deepEqual(
    await gatewayNodePortProblems(await loadRepository("vps")),
    [],
  );
});

test("flag off: the vps render has no node port for the internal Gateway", async () => {
  const output = render(withFlag(await loadRepository("vps"), false));
  assert.doesNotMatch(output, /nodePort: 30443/);
  assert.doesNotMatch(output, /type: NodePort/);
});

test("flag on: the vps render gives the internal Gateway a NodePort Service on 30443", async () => {
  const output = render(withFlag(await loadRepository("vps"), true));
  assert.match(output, /service: \|\s+spec:\s+type: NodePort/);
  assert.match(output, /nodePort: 30443/);
});
