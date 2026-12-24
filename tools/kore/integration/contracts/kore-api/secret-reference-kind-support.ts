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
export const otherNamespace = namespaceOf(secondServiceName, environmentName);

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

export function assertReferenceHoldsNamesOnly(kind: SecretReferenceKind): void {
  const decision = kind(requestOf());
  if (!decision.accepted) {
    assert.fail(
      `a secret reference in its own namespace was refused: ${decision.message}`,
    );
  }
  assert.deepStrictEqual(
    decision.reference,
    { namespace: ownNamespace, secretNames: [secretName] },
    "the secret reference holds more than the namespace of its service and the secret name",
  );
}

export function assertEveryServiceReferenceStaysInItsNamespace(
  kind: SecretReferenceKind,
): void {
  const cases = [
    { service: serviceName, environment: environmentName },
    { service: secondServiceName, environment: environmentName },
    { service: serviceName, environment: otherEnvironmentName },
  ];
  for (const { service, environment } of cases) {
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
  const decision = kind(requestOf({ value: secretValue }));
  if (decision.accepted) {
    assert.fail("a secret reference that carries a secret value was accepted");
  }
  assert.match(decision.message, /holds the secret name only/);
  assert.equal(
    decision.message.includes(secretValue),
    false,
    "the refusal repeats the secret value",
  );
}

export function assertRefusesOtherNamespace(kind: SecretReferenceKind): void {
  const decision = kind(requestOf({ namespace: otherNamespace }));
  if (decision.accepted) {
    assert.fail(
      `a secret reference was accepted in the namespace ${otherNamespace} of another service`,
    );
  }
  assert.ok(
    decision.message.includes(ownNamespace),
    "the refusal does not name the namespace of its service",
  );
}
