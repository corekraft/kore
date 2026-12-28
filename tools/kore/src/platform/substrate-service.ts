export const serviceComponentName = "kore-agent-runtime";

export interface ServiceCatalog {
  components: readonly { name: string; namespace?: string }[];
}

export function serviceNamespace(catalog: ServiceCatalog): string {
  const component = catalog.components.find(
    (candidate) => candidate.name === serviceComponentName,
  );
  if (component === undefined) {
    throw new Error(
      `The component ${serviceComponentName} is not in infra/catalog/components.yaml. The start reads the namespace of the service from that component, so add it there before the start runs.`,
    );
  }
  if (component.namespace === undefined) {
    throw new Error(
      `The component ${serviceComponentName} in infra/catalog/components.yaml has no namespace. Set its namespace, so the start knows where the service runs.`,
    );
  }
  return component.namespace;
}

export const serviceImageName = "agent-runtime-service";

export interface ApprovedImages {
  images: readonly { name: string; image: string }[];
}

export function serviceImage(approved: ApprovedImages): string {
  const entry = approved.images.find(
    (candidate) => candidate.name === serviceImageName,
  );
  if (entry === undefined) {
    throw new Error(
      `The approved images in infra/catalog/approved-images.yaml name no ${serviceImageName} image. The start sets the setup image of Agent Substrate from that entry, so add it there before the start runs.`,
    );
  }
  if (!/@sha256:[0-9a-f]{64}$/.test(entry.image)) {
    throw new Error(
      `The ${serviceImageName} image in infra/catalog/approved-images.yaml is ${entry.image}, which has no sha256 digest. Pin it with its digest, so the start sets the setup image by digest. Then run kore platform up --environment local again.`,
    );
  }
  const at = entry.image.lastIndexOf("@");
  return `${entry.image.slice(0, at).replace(/:[^/:]+$/, "")}${entry.image.slice(at)}`;
}
