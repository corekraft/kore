import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export const serviceName = "undercurrent";
export const ownNamespace = "undercurrent-platform-nonprod";
export const otherNamespace = "flags-platform-nonprod";
export const secretName = "billing-api-key";
export const secretValue = word("sample", "payload", "9d1c");

export interface SecretReferenceRequest {
  readonly service: string;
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

const namespaceOfService: Readonly<Record<string, string>> = {
  [serviceName]: ownNamespace,
};

const valueMessage =
  "A secret reference holds the secret name only. Remove `value` from the request, and write the value to the secrets store.";

function namespaceMessage(request: SecretReferenceRequest): string {
  return `The secret reference of \`${request.service}\` lives in its namespace \`${namespaceOfService[request.service]}\`. Send it to that namespace, not to \`${request.namespace}\`.`;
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
  if (request.namespace !== namespaceOfService[request.service]) {
    return refuse(namespaceMessage(request));
  }
  return accept({
    namespace: request.namespace,
    secretNames: request.secretNames,
  });
};

export const breaksValueRuleKind: SecretReferenceKind = (request) => {
  if (request.namespace !== namespaceOfService[request.service]) {
    return refuse(namespaceMessage(request));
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

function ownRequest(
  overrides: Partial<SecretReferenceRequest> = {},
): SecretReferenceRequest {
  return {
    service: serviceName,
    namespace: ownNamespace,
    secretNames: [secretName],
    ...overrides,
  };
}

export function assertReferenceHoldsNamesOnly(kind: SecretReferenceKind): void {
  const decision = kind(ownRequest());
  if (!decision.accepted) {
    assert.fail(
      `a secret reference in its own namespace was refused: ${decision.message}`,
    );
  }
  assert.equal(
    decision.reference.namespace,
    ownNamespace,
    "the secret reference is not in the namespace of its service",
  );
  assert.deepEqual(decision.reference.secretNames, [secretName]);
  assert.equal(
    decision.reference.value,
    undefined,
    "the secret reference holds a secret value",
  );
  assert.equal(
    JSON.stringify(decision).includes(secretValue),
    false,
    "the decision holds the secret value",
  );
}

export function assertRefusesValue(kind: SecretReferenceKind): void {
  const decision = kind(ownRequest({ value: secretValue }));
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
  const decision = kind(ownRequest({ namespace: otherNamespace }));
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

export const secretReferenceKind: SecretReferenceKind = keepsRuleKind;
