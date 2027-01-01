import { fixedSystemNamespaces } from "./system-namespaces.js";
import type { Component } from "./types.js";

export function applicationNamespaceErrors(components: Component[]): string[] {
  return components.flatMap(({ name, namespace, applicationNamespace }) => {
    if (applicationNamespace === undefined || applicationNamespace === false) {
      return [];
    }
    if (applicationNamespace !== true) {
      return [
        `${name}: applicationNamespace must be a boolean. Set it to true or false in infra/catalog/components.yaml.`,
      ];
    }
    const sharers = components
      .filter(
        (other) =>
          other.namespace === namespace && other.applicationNamespace !== true,
      )
      .map((other) => other.name);
    return [
      ...(fixedSystemNamespaces.includes(namespace)
        ? [
            `${name}: applicationNamespace is refused in fixed system namespace ${namespace}, which is always a platform namespace. Remove applicationNamespace from ${name}, or give it its own application namespace.`,
          ]
        : []),
      ...(sharers.length
        ? [
            `${name}: applicationNamespace is refused because namespace ${namespace} also holds ${sharers.join(", ")}, which does not set applicationNamespace. Give ${name} its own namespace, or remove applicationNamespace from ${name}.`,
          ]
        : []),
    ];
  });
}
