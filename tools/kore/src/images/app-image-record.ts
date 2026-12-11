import type { AppImageService } from "./app-image-lock.js";

function componentImage(source: string, component: string, digest: string) {
  return {
    repository:
      `${source.replace(/^github\.com\//, "ghcr.io/")}/${component}`.toLowerCase(),
    digest,
  };
}

export function appImageRecord(
  source: string,
  commit: string,
  frontend: string,
  bff: string,
): AppImageService {
  return {
    commit,
    components: {
      frontend: componentImage(source, "frontend", frontend),
      bff: componentImage(source, "bff", bff),
    },
  };
}
