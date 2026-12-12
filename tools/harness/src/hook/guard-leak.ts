import type { Finding } from "./guard-verdict.js";
import { warn } from "./guard-verdict.js";

export const PLATFORM_DOMAIN_VARIABLE = "KORE_PLATFORM_DOMAIN";

const VPS_OVERLAY_PLATFORM_DOMAIN = "corekraft.ca";

const REPOSITORY_NAMES = new Set([
  "kore.internal",
  "kore.local",
  "example.com",
  VPS_OVERLAY_PLATFORM_DOMAIN,
]);

type Env = Readonly<Record<string, string | undefined>>;

export function platformDomainOf(env: Env): string | undefined {
  const value = (env[PLATFORM_DOMAIN_VARIABLE] ?? "").trim().toLowerCase();
  return value === "" || REPOSITORY_NAMES.has(value) ? undefined : value;
}

const pattern = (domain: string): RegExp =>
  new RegExp(
    `(?<![a-z0-9-])${domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9-])`,
    "i",
  );

export function domainLeak(text: string, domain: string | undefined): Finding {
  if (domain === undefined || !pattern(domain).test(text)) {
    return null;
  }
  return warn(
    "platform-domain-leak",
    "This text names the platform domain that KORE_PLATFORM_DOMAIN holds on this machine, which the public repository never holds. " +
      "Instead, write example.com in its place.",
  );
}
