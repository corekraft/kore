export interface CrdOwnership {
  name: string;
  rendered: string[];
  declared: string[];
}

const label = "[a-z0-9]([-a-z0-9]*[a-z0-9])?";
const crdName = new RegExp(`^${label}(\\.${label}){2,}$`);

export function renderedCrdNames(manifest: string): string[] {
  const names = manifest
    .split(/^---\s*$/m)
    .filter((doc) => /^kind:\s*CustomResourceDefinition\s*$/m.test(doc))
    .map(
      (doc) =>
        /^metadata:[ \t]*\n(?:[ \t]+.*\n|\n)*?[ ]{2}name:[ \t]*"?([^"\s]+)/m.exec(
          doc,
        )?.[1],
    )
    .filter((name): name is string => name !== undefined);
  return [...new Set(names)].sort();
}

export function crdNameFormatErrors(
  component: string,
  declared: string[],
): string[] {
  return declared
    .filter((crd) => !crdName.test(crd))
    .map(
      (crd) =>
        `${component}: ownsCRDs entry ${crd} must look like <plural>.<group>`,
    );
}

export function checkCrdOwnership(components: CrdOwnership[]): string[] {
  const errors: string[] = [];
  const installers = new Map<string, string>();
  for (const { name, rendered, declared } of components) {
    for (const crd of rendered.filter((c) => !declared.includes(c))) {
      errors.push(
        `${name} installs CRD ${crd} but does not declare it in ownsCRDs`,
      );
    }
    for (const crd of declared.filter((c) => !rendered.includes(c))) {
      errors.push(
        `${name} declares CRD ${crd} in ownsCRDs but its chart does not install it`,
      );
    }
    for (const crd of rendered) {
      const other = installers.get(crd);
      if (other) {
        errors.push(
          `CRD ${crd} is installed by multiple components: ${other} and ${name}`,
        );
      }
      installers.set(crd, name);
    }
  }
  return errors;
}

function isApiGroup(group: string): boolean {
  return crdName.test(`x.${group}`);
}

function crdGroup(crd: string): string {
  return crd.slice(crd.indexOf(".") + 1);
}

export interface CrdClaims {
  name: string;
  ownsCRDs: string[];
  ownsCRDGroups?: string[];
}

export function crdOwners(components: CrdClaims[], crd: string): string[] {
  const group = crdGroup(crd);
  return components
    .filter(
      (c) =>
        c.ownsCRDs.includes(crd) || (c.ownsCRDGroups ?? []).includes(group),
    )
    .map((c) => c.name)
    .sort();
}

export function crdGroupErrors(components: CrdClaims[]): string[] {
  const errors: string[] = [];
  const claimed = new Map<string, string>();
  for (const { name, ownsCRDGroups = [] } of components) {
    for (const group of ownsCRDGroups) {
      if (!isApiGroup(group)) {
        errors.push(
          `${name}: ownsCRDGroups entry ${group} must be an API group such as widgets.example.com`,
        );
        continue;
      }
      const other = claimed.get(group);
      if (other && other !== name) {
        errors.push(
          `CRD group ${group} is claimed by multiple components: ${other} and ${name}`,
        );
      }
      claimed.set(group, name);
    }
  }
  for (const { name, ownsCRDs } of components) {
    for (const crd of ownsCRDs) {
      const group = crdGroup(crd);
      const claimant = claimed.get(group);
      if (claimant && claimant !== name) {
        errors.push(
          `CRD ${crd} is owned by ${name} but ${claimant} claims its group ${group}`,
        );
      }
    }
  }
  return errors;
}

export function providerOwnsCrd(
  providerGroups: Record<string, string> | undefined,
  crd: string,
): boolean {
  return Object.hasOwn(providerGroups ?? {}, crdGroup(crd));
}

const k3sHostFlag = "k3s-kubelet-reserves";
const k3sShippedCrdGroups = ["k3s.cattle.io", "helm.cattle.io"];

export const providerShippedCrdGroups: Record<string, readonly string[]> = {
  k3d: k3sShippedCrdGroups,
  managed: [],
};

export function providerCrdGroupErrors(
  provider: string,
  providerGroups: Record<string, string> | undefined,
  components: CrdClaims[],
  features?: Record<string, boolean>,
): string[] {
  const shipped = [
    ...(providerShippedCrdGroups[provider] ?? []),
    ...(Object.hasOwn(features ?? {}, k3sHostFlag) ? k3sShippedCrdGroups : []),
  ];
  return Object.entries(providerGroups ?? {}).flatMap(([group, reason]) => {
    const prefix = `environment.providerOwnedCRDGroups: ${group}`;
    if (!isApiGroup(group)) {
      return [`${prefix} must be an API group such as widgets.example.com`];
    }
    const errors: string[] = [];
    if (!shipped.includes(group)) {
      errors.push(
        `${prefix} is not shipped by ${provider}; claim it in a catalog component with ownsCRDGroups instead`,
      );
    }
    if (typeof reason !== "string" || reason.trim() === "") {
      errors.push(`${prefix} needs a reason`);
    }
    const owners = components
      .filter(
        (c) =>
          (c.ownsCRDGroups ?? []).includes(group) ||
          c.ownsCRDs.some((crd) => crdGroup(crd) === group),
      )
      .map((c) => c.name)
      .sort();
    if (owners.length > 0) {
      errors.push(
        `${prefix} is also owned by ${owners.join(" and ")}; a group has one owner`,
      );
    }
    return errors;
  });
}
