export interface StorageNamespaceOptions {
  name: string;
  sharedGateway: boolean;
}

export interface NamespaceManifest {
  apiVersion: "v1";
  kind: "Namespace";
  metadata: { name: string; labels: Record<string, string> };
}

export function storageNamespaceManifest(
  options: StorageNamespaceOptions,
): NamespaceManifest {
  return {
    apiVersion: "v1",
    kind: "Namespace",
    metadata: {
      name: options.name,
      labels: options.sharedGateway
        ? { "platform.kore.dev/shared-gateway": "true" }
        : {},
    },
  };
}
