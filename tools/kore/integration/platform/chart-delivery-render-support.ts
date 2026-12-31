import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  enabledComponents,
  releaseOwner,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import { composeChartDelivery } from "../../src/platform/index.js";

export const releaseSigner =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.0.0";

export const digestOf = (position: number) =>
  `sha256:${((position % 15) + 1).toString(16).repeat(64)}`;

export function lockFor(
  components: readonly Component[],
  authorizedSigner?: string,
): unknown {
  return {
    version: 1,
    ...(authorizedSigner === undefined
      ? {}
      : { authorizedSigners: [authorizedSigner] }),
    entries: Object.fromEntries(
      components.map((component, position) => [
        component.name,
        {
          chart: `registry.example.com/charts/${component.name}`,
          version: "0.0.0-0123456789ab",
          digest: digestOf(position),
          ...(authorizedSigner === undefined
            ? {}
            : { signer: authorizedSigner }),
        },
      ]),
    ),
  };
}

export async function composeEnvironmentDelivery(
  repository: Repository,
): Promise<Repository> {
  const handedOver = enabledComponents(repository).filter(
    (component) =>
      releaseOwner(repository.environment, component) === "argocd",
  );
  if (handedOver.length === 0) {
    return repository;
  }
  const directory = await mkdtemp(join(tmpdir(), "kore-chart-delivery-args-"));
  const lockPath = join(directory, "platform-charts.lock.json");
  await writeFile(
    lockPath,
    JSON.stringify(
      lockFor(
        handedOver,
        repository.environment.provider === "managed"
          ? releaseSigner
          : undefined,
      ),
    ),
  );
  return await composeChartDelivery(repository, lockPath);
}
