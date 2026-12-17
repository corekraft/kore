import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const flag = "argocd-core-sync-waves";

const syncWave = /^\s+argocd\.argoproj\.io\/sync-wave:/m;

const syncWaveOne = /^\s+argocd\.argoproj\.io\/sync-wave: "?1"?$/m;

function withFlag(
  repository: Repository,
  value: boolean | undefined,
): Repository {
  const { [flag]: _omitted, ...others } = repository.environment.features ?? {};
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: value === undefined ? others : { ...others, [flag]: value },
    },
  };
}

function renderPlatformConfig(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function isWildcardCertificate(document: string): boolean {
  return (
    /^kind: Certificate$/m.test(document) &&
    /^\s+name: kore-platform-wildcard$/m.test(document)
  );
}

function wildcardCertificate(output: string): string {
  const certificate = output.split(/^---$/m).find(isWildcardCertificate);
  assert.ok(
    certificate,
    "the platform-config render carries the platform wildcard Certificate",
  );
  return certificate;
}

test.skip("Capability request: platform-config orders the wildcard Certificate after its other resources, behind argocd-core-sync-waves (https://github.com/corekraft/kore/issues/6381). With argocd-core-sync-waves on in nonprod, the platform wildcard Certificate carries sync wave 1. Every other resource of platform-config stays at wave 0.", async () => {
  const output = renderPlatformConfig(
    withFlag(await loadRepository("nonprod"), true),
  );
  assert.match(
    wildcardCertificate(output),
    syncWaveOne,
    "the platform wildcard Certificate carries the Argo CD sync wave annotation with the value 1",
  );
  const others = output
    .split(/^---$/m)
    .filter(
      (document) =>
        /^kind: /m.test(document) && !isWildcardCertificate(document),
    );
  assert.deepEqual(
    others.filter((document) => syncWave.test(document)),
    [],
    "no other resource of platform-config carries an Argo CD sync wave annotation",
  );
});

test.each(["nonprod", "prod"])(
  "with argocd-core-sync-waves off in %s, the platform-config render equals that of an overlay that never names the flag, and the wildcard Certificate carries no sync wave",
  async (environment) => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.[flag], false);
    const off = renderPlatformConfig(withFlag(repository, false));
    assert.equal(off, renderPlatformConfig(withFlag(repository, undefined)));
    assert.doesNotMatch(wildcardCertificate(off), syncWave);
  },
);

test.skip("Add the certificate restore step from the off-box backup behind a flag that is off (https://github.com/corekraft/kore/issues/6306). The restore step puts the Secret kore-platform-wildcard-tls into kore-system before Argo CD first syncs kore-platform-config. A restored wildcard Secret whose names and issuer annotations match the Certificate makes cert-manager order nothing, and a different issuer annotation makes it order.", async () => {
  const certificate = wildcardCertificate(
    renderPlatformConfig(withFlag(await loadRepository("nonprod"), true)),
  );
  const secretName = /^  secretName: (\S+)$/m.exec(certificate)?.[1];
  const issuerName = /^    name: (\S+)$/m.exec(certificate)?.[1];
  assert.ok(secretName, "the wildcard Certificate names the Secret it writes");
  assert.ok(issuerName, "the wildcard Certificate names its issuer");
  assert.match(certificate, /^    kind: ClusterIssuer$/m);
});
