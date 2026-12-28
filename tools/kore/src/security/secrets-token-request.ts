import type { SuborgApiToken } from "./suborg-api-token-store.js";

export const TOKEN_SERVICE = "kore-api-tokens";

export const RESERVED_PREFIX = "kore-";

export const reservedServiceRefusal = `That service name starts with ${RESERVED_PREFIX}, which the platform reserves for API tokens. Use another service name for the secret, such as billing, then retry.`;

export function isReservedName(name: string): boolean {
  return name.startsWith(RESERVED_PREFIX);
}

export function reservedSuborgRefusal(suborg: string): string {
  return `The suborg ${suborg} starts with ${RESERVED_PREFIX}, which the platform reserves. Rename the suborg, then retry.`;
}

const reservedRoleWords = ["removal-", "credentials-", "workers-"];

const reservedSuborgNameOnly = "any-suborg";

export function suborgNameRefusal(suborg: string): string | undefined {
  const reserved =
    suborg.startsWith(RESERVED_PREFIX) ||
    reservedRoleWords.some((word) => suborg.startsWith(word)) ||
    suborg === reservedSuborgNameOnly;
  if (!reserved) {
    return undefined;
  }
  return `The suborg ${suborg} is reserved. A suborg name must not begin with ${RESERVED_PREFIX}, which the platform reserves, or with removal-, credentials- or workers-, each of which is part of a role name of this stack. It must not be any-suborg, because this stack keeps it for one of its roles. Rename the suborg, then retry.`;
}

export function aheadVersionRefusal(
  token: SuborgApiToken,
  current: number,
  expectedVersion: number,
): string {
  return `The expected version of API token ${token.name} of suborg ${token.suborg} is ${expectedVersion}, which is above its current version ${current}, so rotate wrote nothing. Read the current version with find, then retry at that version.`;
}

const requestIdForm =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isRequestId(id: string): boolean {
  return requestIdForm.test(id);
}

export function requestKeyOf(requestId: string): string {
  return `request-${requestId}`;
}

export function checkRequestId(requestId: string): void {
  if (!isRequestId(requestId)) {
    throw new Error(
      "The request ID must be a lower-case UUID, such as 0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a. Make one request ID for each new value, then retry.",
    );
  }
}

export class CheckAndSetRefused extends Error {
  constructor() {
    super(
      "OpenBao refused the check-and-set, because the current version is not the expected version. Nothing was written. Read the current version of the token, then retry at that version.",
    );
    this.name = "CheckAndSetRefused";
  }
}

export async function isCheckAndSetRefusal(
  response: Response,
): Promise<boolean> {
  if (response.status !== 400) {
    return false;
  }
  const { errors } = (await response.json().catch(() => ({}))) as {
    errors?: unknown;
  };
  return (
    Array.isArray(errors) &&
    errors.some(
      (item) => typeof item === "string" && item.includes("check-and-set"),
    )
  );
}

export function checkExpectedVersion(expectedVersion: number): void {
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
    throw new Error(
      "The expected version must be a whole number from 0 up, such as 2. Read the current version of the token, then retry.",
    );
  }
}
