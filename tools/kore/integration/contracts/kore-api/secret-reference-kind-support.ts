import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export const serviceName = "undercurrent";
export const secondServiceName = "flags";
export const environmentName = "nonprod";
export const otherEnvironmentName = "prod";
export const secretName = "billing-api-key";
export const secretValue = word("sample", "payload", "9d1c");

export function namespaceOf(service: string, environment: string): string {
  return `${service}-platform-${environment}`;
}

export const ownNamespace = namespaceOf(serviceName, environmentName);

export interface SecretReferenceRequest {
  readonly service: string;
  readonly environment: string;
  readonly namespace: string;
  readonly secretNames: readonly string[];
  readonly value?: string;
}

export interface SecretReference {
  readonly namespace: string;
  readonly secretNames: readonly string[];
  readonly value?: string;
}

export type SecretReferenceDecision =
  | { readonly accepted: true; readonly reference: SecretReference }
  | { readonly accepted: false; readonly message: string };

export type SecretReferenceKind = (
  request: SecretReferenceRequest,
) => SecretReferenceDecision;

const valueMessage =
  "A secret reference holds the secret name only. Remove `value` from the request, and write the value to the secrets store.";

function namespaceMessage(
  request: SecretReferenceRequest,
  owned: string,
): string {
  return `The secret reference of \`${request.service}\` in \`${request.environment}\` lives in its namespace \`${owned}\`. Send it to that namespace, not to \`${request.namespace}\`.`;
}

function refuse(message: string): SecretReferenceDecision {
  return { accepted: false, message };
}

function accept(reference: SecretReference): SecretReferenceDecision {
  return { accepted: true, reference };
}

export const keepsRuleKind: SecretReferenceKind = (request) => {
  if (request.value !== undefined) {
    return refuse(valueMessage);
  }
  const owned = namespaceOf(request.service, request.environment);
  if (request.namespace !== owned) {
    return refuse(namespaceMessage(request, owned));
  }
  return accept({
    namespace: request.namespace,
    secretNames: request.secretNames,
  });
};

export const breaksValueRuleKind: SecretReferenceKind = (request) => {
  const owned = namespaceOf(request.service, request.environment);
  if (request.namespace !== owned) {
    return refuse(namespaceMessage(request, owned));
  }
  return accept({
    namespace: request.namespace,
    secretNames: request.secretNames,
    ...(request.value === undefined ? {} : { value: request.value }),
  });
};

export const breaksNamespaceRuleKind: SecretReferenceKind = (request) => {
  if (request.value !== undefined) {
    return refuse(valueMessage);
  }
  return accept({
    namespace: request.namespace,
    secretNames: request.secretNames,
  });
};

export const breaksFixedNamespaceKind: SecretReferenceKind = (request) => {
  if (request.value !== undefined) {
    return refuse(valueMessage);
  }
  if (request.namespace !== ownNamespace) {
    return refuse(namespaceMessage(request, ownNamespace));
  }
  return accept({
    namespace: request.namespace,
    secretNames: request.secretNames,
  });
};

export const breaksOneServiceKind: SecretReferenceKind = (request) => {
  if (request.service !== serviceName) {
    return refuse(
      `The service \`${request.service}\` has no secret reference rule.`,
    );
  }
  return keepsRuleKind(request);
};

export const breaksAcceptsAnythingKind: SecretReferenceKind = (request) =>
  accept({
    namespace: request.namespace,
    secretNames: request.secretNames,
    ...(request.value === undefined ? {} : { value: request.value }),
  });

export const breaksRefusesEverythingKind: SecretReferenceKind = () =>
  refuse(valueMessage);

export const breaksValueInProdKind: SecretReferenceKind = (request) =>
  request.environment === otherEnvironmentName
    ? breaksValueRuleKind(request)
    : keepsRuleKind(request);

export const breaksOtherNamespaceInProdKind: SecretReferenceKind = (request) =>
  request.environment === otherEnvironmentName
    ? accept({ namespace: request.namespace, secretNames: request.secretNames })
    : keepsRuleKind(request);

export const breaksHoldsMoreOutsideNonprodKind: SecretReferenceKind = (
  request,
) => {
  const decision = keepsRuleKind(request);
  if (!decision.accepted || request.environment === environmentName) {
    return decision;
  }
  const held = { ...decision.reference, environment: request.environment };
  return accept(held);
};

function requestOf(
  overrides: Partial<SecretReferenceRequest> = {},
): SecretReferenceRequest {
  return {
    service: serviceName,
    environment: environmentName,
    namespace: ownNamespace,
    secretNames: [secretName],
    ...overrides,
  };
}

const contractCases: readonly {
  readonly service: string;
  readonly environment: string;
}[] = [
  { service: serviceName, environment: environmentName },
  { service: secondServiceName, environment: environmentName },
  { service: serviceName, environment: otherEnvironmentName },
];

export function assertReferenceHoldsNamesOnly(kind: SecretReferenceKind): void {
  for (const { service, environment } of contractCases) {
    const namespace = namespaceOf(service, environment);
    const decision = kind(requestOf({ service, environment, namespace }));
    if (!decision.accepted) {
      assert.fail(
        `a secret reference of ${service} in ${environment} was refused in its own namespace: ${decision.message}`,
      );
    }
    assert.deepStrictEqual(
      decision.reference,
      { namespace, secretNames: [secretName] },
      `the secret reference of ${service} in ${environment} holds more than the namespace of its service and the secret name`,
    );
  }
}

export function assertEveryServiceReferenceStaysInItsNamespace(
  kind: SecretReferenceKind,
): void {
  for (const { service, environment } of contractCases) {
    const namespace = namespaceOf(service, environment);
    const decision = kind(requestOf({ service, environment, namespace }));
    if (!decision.accepted) {
      assert.fail(
        `a secret reference of ${service} in ${environment} was refused: ${decision.message}`,
      );
    }
    assert.equal(
      decision.reference.namespace,
      namespace,
      `a secret reference of ${service} in ${environment} was accepted in a namespace other than its own`,
    );
  }
}

export function assertRefusesValue(kind: SecretReferenceKind): void {
  for (const { service, environment } of contractCases) {
    const namespace = namespaceOf(service, environment);
    const own = kind(requestOf({ service, environment, namespace }));
    if (!own.accepted) {
      assert.fail(
        `a secret reference of ${service} in ${environment} was refused without a secret value: ${own.message}`,
      );
    }
    const decision = kind(
      requestOf({ service, environment, namespace, value: secretValue }),
    );
    if (decision.accepted) {
      assert.fail(
        `a secret reference of ${service} in ${environment} that carries a secret value was accepted`,
      );
    }
    assert.match(decision.message, /holds the secret name only/);
    assert.equal(
      decision.message.includes(secretValue),
      false,
      "the refusal repeats the secret value",
    );
  }
}

export function assertRefusesOtherNamespace(kind: SecretReferenceKind): void {
  for (const { service, environment } of contractCases) {
    const namespace = namespaceOf(service, environment);
    const own = kind(requestOf({ service, environment, namespace }));
    if (!own.accepted) {
      assert.fail(
        `a secret reference of ${service} in ${environment} was refused in its own namespace ${namespace}: ${own.message}`,
      );
    }
    const otherService =
      service === serviceName ? secondServiceName : serviceName;
    const otherServiceNamespace = namespaceOf(otherService, environment);
    const decision = kind(
      requestOf({ service, environment, namespace: otherServiceNamespace }),
    );
    if (decision.accepted) {
      assert.fail(
        `a secret reference of ${service} in ${environment} was accepted in the namespace ${otherServiceNamespace} of another service`,
      );
    }
    assert.ok(
      decision.message.includes(namespace),
      `the refusal of a secret reference of ${service} in ${environment} does not name the namespace ${namespace} of its service`,
    );
  }
}
