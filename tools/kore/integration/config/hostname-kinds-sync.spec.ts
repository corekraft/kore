import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const syncFile = "infra/charts/kore-policy-sync/templates/config.yaml";

const listenerSetKinds = [
  "{ group: gateway.networking.k8s.io, version: v1, kind: TLSRoute }",
  "{ group: gateway.networking.k8s.io, version: v1, kind: GRPCRoute }",
  "{ group: gateway.networking.k8s.io, version: v1, kind: ListenerSet }",
  "{ group: cert-manager.io, version: v1, kind: Certificate }",
];

test.skip("the policy sync replicates TLSRoute, GRPCRoute, ListenerSet and Certificate, which the listener-set hostname constraint reads, once the Admission policy change merges (https://github.com/corekraft/kore/issues/6312)", async () => {
  const sync = await readFile(join(await findRoot(), syncFile), "utf8");
  for (const kind of listenerSetKinds) {
    expect(sync).toContain(kind);
  }
});
