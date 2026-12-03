import {
  platformDomainVariable,
  runTimeDomain,
  type Environment,
} from "../config/index.js";
import {
  DomainExpiryError,
  expiryNotice,
  expiryWindowDays,
  parseRdapExpiry,
} from "./domain-expiry.js";

export type DomainExpiryResult =
  | { status: "ok"; daysLeft: number }
  | { status: "notify"; daysLeft: number; message: string }
  | { status: "unknown"; cause: string };

export interface DomainExpiryInput {
  environment: Environment;
  env: NodeJS.ProcessEnv;
  read: (domain: string) => Promise<string>;
  now: Date;
}

export async function checkDomainExpiry(
  input: DomainExpiryInput,
): Promise<DomainExpiryResult> {
  const domain = runTimeDomain(input.environment, input.env);
  if (domain === undefined) {
    return {
      status: "unknown",
      cause: `${platformDomainVariable} is not set for this environment; set it to the platform domain in the shell that runs the check, then retry`,
    };
  }
  let expiresAt: Date;
  try {
    expiresAt = parseRdapExpiry(await input.read(domain));
  } catch (error) {
    if (error instanceof DomainExpiryError) {
      return { status: "unknown", cause: error.message };
    }
    throw error;
  }
  const notice = expiryNotice(expiresAt, input.now);
  if (!notice.notify) {
    return { status: "ok", daysLeft: notice.daysLeft };
  }
  return {
    status: "notify",
    daysLeft: notice.daysLeft,
    message: `the platform domain's registration expires in ${notice.daysLeft} days (under ${expiryWindowDays}); renew it at the registrar before it lapses`,
  };
}
