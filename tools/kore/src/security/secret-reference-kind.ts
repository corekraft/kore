export interface SecretReferenceRequest {
  readonly service: string;
  readonly environment: string;
  readonly namespace: string;
  readonly secretNames: readonly string[];
  readonly suborg?: string;
  readonly value?: string;
}

export interface SecretReference {
  readonly namespace: string;
  readonly secretNames: readonly string[];
}

export type SecretReferenceDecision =
  | { readonly accepted: true; readonly reference: SecretReference }
  | { readonly accepted: false; readonly message: string };

export function namespaceOfService(
  service: string,
  environment: string,
  suborg = "platform",
): string {
  return `${service}-${suborg}-${environment}`;
}

const valueMessage =
  "A secret reference holds the secret name only. Remove `value` from the request, and write the value to the secrets store.";

function refuse(message: string): SecretReferenceDecision {
  return { accepted: false, message };
}

export function secretReferenceKind(
  request: SecretReferenceRequest,
): SecretReferenceDecision {
  if (request.value !== undefined) {
    return refuse(valueMessage);
  }
  const owned = namespaceOfService(
    request.service,
    request.environment,
    request.suborg,
  );
  if (request.namespace !== owned) {
    return refuse(
      `The secret reference of \`${request.service}\` in \`${request.environment}\` lives in its namespace \`${owned}\`. Send it to that namespace, not to \`${request.namespace}\`.`,
    );
  }
  return {
    accepted: true,
    reference: { namespace: owned, secretNames: request.secretNames },
  };
}
