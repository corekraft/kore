import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Repository } from "../config/index.js";
import {
  localRegistryReference,
  localSignArgs,
  publishedDigest,
  publishImageCopy,
  verifiedRegistryAddress,
  withLocalSigner,
  withPublishSession,
  type RegistryClient,
  type RegistryDependencies,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";

const probeRepository = "kore-admission-probe";

export interface UntrustedImages {
  unsigned: string;
  foreignSigned: string;
}

export interface ProbeDependencies {
  registry?: RegistryDependencies;
  digest?: (repositoryPath: string, client: RegistryClient) => Promise<string>;
}

type PublishSession = Parameters<Parameters<typeof withPublishSession>[2]>[0];

async function pushProbeCopy(
  repository: Repository,
  runner: Runner,
  session: PublishSession,
  copy: { address: string; source: string; name: string },
  dependencies: ProbeDependencies,
): Promise<string> {
  const path = `${probeRepository}/${copy.name}`;
  await publishImageCopy(
    repository,
    runner,
    { tag: copy.source, address: copy.address, target: `${path}:kore-local` },
    session,
  );
  await localRegistryReference(
    repository,
    runner,
    `${copy.address}/${path}`,
    dependencies.registry,
  );
  const digestOf = dependencies.digest ?? publishedDigest;
  return `${copy.address}/${path}@${await digestOf(path, session.client)}`;
}

export async function publishSignedCopy(
  repository: Repository,
  runner: Runner,
  source: string,
  name: string,
  dependencies: ProbeDependencies = {},
): Promise<string> {
  const address = await verifiedRegistryAddress(repository, runner);
  return await withPublishSession(repository, runner, async (session) =>
    withLocalSigner(repository, runner, async (signer) => {
      const reference = await pushProbeCopy(
        repository,
        runner,
        session,
        { address, source, name },
        dependencies,
      );
      await runner.run(
        "cosign",
        localSignArgs(
          signer.key,
          await localRegistryReference(
            repository,
            runner,
            reference,
            dependencies.registry,
          ),
          session.client.caFile,
        ),
        {
          capture: true,
          env: { ...signer.env, ...session.client.env },
          kubeconfig: signer.kubeconfig,
        },
      );
      return reference;
    }),
  );
}

export async function publishUntrustedCopies(
  repository: Repository,
  runner: Runner,
  source: string,
  dependencies: ProbeDependencies = {},
): Promise<UntrustedImages> {
  const address = await verifiedRegistryAddress(repository, runner);
  return await withPublishSession(repository, runner, async (session) => {
    const published: Record<string, string> = {};
    for (const name of ["unsigned", "foreign-signed"]) {
      published[name] = await pushProbeCopy(
        repository,
        runner,
        session,
        { address, source, name },
        dependencies,
      );
    }
    const foreign = published["foreign-signed"]!;
    const directory = await mkdtemp(join(tmpdir(), "kore-throwaway-key-"));
    try {
      const env = { ...process.env, COSIGN_PASSWORD: "" };
      await runner.run("cosign", ["generate-key-pair"], {
        capture: true,
        cwd: directory,
        env,
      });
      await runner.run(
        "cosign",
        localSignArgs(
          join(directory, "cosign.key"),
          await localRegistryReference(
            repository,
            runner,
            foreign,
            dependencies.registry,
          ),
          session.client.caFile,
        ),
        { capture: true, env: { ...env, ...session.client.env } },
      );
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
    return { unsigned: published["unsigned"]!, foreignSigned: foreign };
  });
}
