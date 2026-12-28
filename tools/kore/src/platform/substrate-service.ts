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
