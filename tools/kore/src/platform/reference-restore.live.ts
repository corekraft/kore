import type { Repository } from "../config/index.js";
import {
  localRegistryReference,
  localSignArgs,
  withLocalSigner,
  withPublishSession,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";

export async function withReferenceSigned<T>(
  repository: Repository,
  runner: Runner,
  image: string,
  body: () => Promise<T>,
): Promise<T> {
  try {
    return await body();
  } finally {
    await withPublishSession(repository, runner, async (session) =>
      withLocalSigner(repository, runner, async (signer) => {
        await runner.run(
          "cosign",
          localSignArgs(
            signer.key,
            await localRegistryReference(repository, runner, image),
            session.client.caFile,
          ),
          {
            capture: true,
            env: { ...signer.env, ...session.client.env },
            kubeconfig: signer.kubeconfig,
          },
        );
      }),
    );
  }
}
