import { registryPlan, type Repository } from "../config/index.js";
import type { AppImageComponent } from "./app-image-lock.js";
import { ghcrHost } from "./image-copy-plan.js";

export function appImageReference(
  repository: Repository,
  component: AppImageComponent,
): string {
  const prefix = `${ghcrHost}/`;
  if (!component.repository.startsWith(prefix)) {
    throw new Error(
      `app image repository ${component.repository} is not on ${ghcrHost}; rewrite it in the app image lock as ${ghcrHost}/<owner>/<name>/<component>`,
    );
  }
  const path = component.repository.slice(prefix.length);
  const { address } = registryPlan(repository.environment);
  return `${address}/${path}@${component.digest}`;
}
