import { randomUUID } from "node:crypto";

export interface CredentialPort {
  issue(requestId: string): string;
  find(requestId: string): string | undefined;
  markInUse(id: string): void;
  revoke(id: string): void;
  isValid(id: string): boolean;
}

type CredentialState = "valid" | "revoked";

export function memoryCredentials(): CredentialPort {
  const states = new Map<string, CredentialState>();
  const idByRequest = new Map<string, string>();
  let inUse: string | undefined;

  function stateOf(id: string): CredentialState {
    const state = states.get(id);
    if (state === undefined) {
      throw new Error(
        `No credential with id \`${id}\`. Call issue() to get the id of a credential.`,
      );
    }
    return state;
  }

  return {
    issue(requestId) {
      const issued = idByRequest.get(requestId);
      if (issued !== undefined) {
        return issued;
      }
      const id = randomUUID();
      states.set(id, "valid");
      idByRequest.set(requestId, id);
      return id;
    },
    find(requestId) {
      return idByRequest.get(requestId);
    },
    markInUse(id) {
      if (stateOf(id) === "revoked") {
        throw new Error(
          "The credential is revoked and cannot be marked in use. Call issue() and mark the new credential in use.",
        );
      }
      if (inUse === id) {
        return;
      }
      for (const [other, state] of states) {
        if (other !== id && state === "valid") {
          states.set(other, "revoked");
        }
      }
      inUse = id;
    },
    revoke(id) {
      stateOf(id);
      states.set(id, "revoked");
    },
    isValid(id) {
      return states.get(id) === "valid";
    },
  };
}
