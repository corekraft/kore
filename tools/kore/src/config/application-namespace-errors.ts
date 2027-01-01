import { fixedSystemNamespaces } from "./system-namespaces.js";
import type { Component } from "./types.js";

function errorsOf(component: Component, components: Component[]): string[] {
  const value: unknown = component.applicationNamespace;
  if (value === undefined || value === false) {
    return [];
  }
  if (value !== true) {
    return [
      `${component.name}: applicationNamespace must be a boolean. Set it to true or false in infra/catalog/components.yaml.`,
    ];
  }
  const errors: string[] = [];
  if (fixedSystemNamespaces.includes(component.namespace)) {
    errors.push(
      `${component.name}: applicationNamespace is refused in fixed system namespace ${component.namespace}, which is always a platform namespace. Remove applicationNamespace from ${component.name}, or give it its own application namespace.`,
    );
  }
  const sharers = components
    .filter(
      (other) =>
        other.namespace === component.namespace &&
        other.applicationNamespace !== true,
    )
    .map((other) => other.name);
  if (sharers.length) {
    errors.push(
      `${component.name}: applicationNamespace is refused because namespace ${component.namespace} also holds ${sharers.join(", ")}, which does not set applicationNamespace. Give ${component.name} its own namespace, or remove applicationNamespace from ${component.name}.`,
    );
  }
  return errors;
}

export function applicationNamespaceErrors(components: Component[]): string[] {
  return components.flatMap((component) => errorsOf(component, components));
}
