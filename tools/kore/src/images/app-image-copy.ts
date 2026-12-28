import type { Repository } from "../config/index.js";
import { prepareAppImageCopy } from "./app-image-copy-data.js";
import {
  appImageTargetRepository,
  copyAppImageComponent,
} from "./app-image-component-copy.js";
import { checkAppImageCopy } from "./app-image-copy-check.js";
import { ghcrLogin, withCopyEnvironment } from "./image-copy-env.js";
import {
  ensureRegistryForward,
  type RegistryDependencies,
} from "./registry.js";
import { loadRegistryCredential } from "./registry-auth.js";
import { loadRegistryCa } from "./registry-tls.js";

type Runner = Parameters<typeof ensureRegistryForward>[1];

export interface AppImageCopyResult {
  service: string;
  images: {
    component: "frontend" | "bff";
    reference: string;
    copied: boolean;
  }[];
}

export async function copyAppImageService(
  repository: Repository,
  runner: Runner,
  service: string,
  dependencies?: RegistryDependencies,
): Promise<AppImageCopyResult> {
  const data = await prepareAppImageCopy(repository, service);
  await ensureForward(repository, runner, dependencies);
  const push = await loadRegistryCredential(repository, runner, "push");
  const ca = await loadRegistryCa(repository, runner);
  const ghcr = await ghcrLogin(runner);
  return await withCopyEnvironment(
    { ghcr, push },
    ca,
    undefined,
    async ({ env, caFile }) => {
      const images: AppImageCopyResult["images"] = [];
      for (const component of ["frontend", "bff"] as const) {
        const locked = data.entry.components[component];
        const reference = data.references[component];
        if (locked === undefined || reference === undefined) {
          continue;
        }
        const copied = await copyAppImageComponent(
          runner,
          component,
          locked,
          env,
        );
        images.push({ component, reference, copied });
      }
      const { frontend, bff } = data.entry.components;
      const copiedEntry = {
        ...data.entry,
        components: {
          ...(frontend === undefined
            ? {}
            : {
                frontend: {
                  ...frontend,
                  repository: appImageTargetRepository(frontend.repository),
                },
              }),
          bff: { ...bff, repository: appImageTargetRepository(bff.repository) },
        },
      };
      await checkAppImageCopy(
        runner,
        service,
        copiedEntry,
        { source: data.source, subjects: data.subjects },
        { env, caFile },
      );
      return { service, images };
    },
  );
}

async function ensureForward(
  repository: Repository,
  runner: Runner,
  dependencies: RegistryDependencies | undefined,
): Promise<void> {
  try {
    await ensureRegistryForward(repository, runner, dependencies);
  } catch (error) {
    const first = error instanceof Error ? error.message : String(error);
    const context = repository.environment.kubeContext;
    throw new Error(
      `${first} The forward to 127.0.0.1:30500 did not start in the context ${context}. To check: kubectl --context ${context} --namespace kore-registry get pods`,
      { cause: error },
    );
  }
}
