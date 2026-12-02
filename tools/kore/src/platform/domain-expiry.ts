export const expiryWindowDays = 30;

const dayMs = 86_400_000;

export class DomainExpiryError extends Error {}

const rfc3339 =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const fixClause =
  "check the registrar's RDAP response against the parser, then record the result on #1622";

function refusal(cause: string): DomainExpiryError {
  return new DomainExpiryError(`${cause}; fix: ${fixClause}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseRdapExpiry(text: string): Date {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    throw refusal(
      "the RDAP response is not JSON; the registry did not return a domain record",
    );
  }
  if (!isRecord(document)) {
    throw refusal(
      "the RDAP response is not a JSON object; the registry did not return a domain record",
    );
  }
  const events = document["events"];
  if (!Array.isArray(events)) {
    throw refusal(
      "the RDAP response has no events list; the registry does not publish events for this domain",
    );
  }
  const expirations = events.filter(
    (event): event is Record<string, unknown> =>
      isRecord(event) && event["eventAction"] === "expiration",
  );
  if (expirations.length === 0) {
    throw refusal(
      "the RDAP response has no expiration event; the registrar does not publish one",
    );
  }
  if (expirations.length > 1) {
    throw refusal(
      "the RDAP response has more than one expiration event, so the expiry is ambiguous",
    );
  }
  const eventDate = expirations[0]?.["eventDate"];
  if (typeof eventDate !== "string") {
    throw refusal("the expiration event's eventDate is not a string");
  }
  const parsed = Date.parse(eventDate);
  if (!rfc3339.test(eventDate) || Number.isNaN(parsed)) {
    throw refusal(
      "the expiration event's eventDate is not an RFC 3339 date-time",
    );
  }
  return new Date(parsed);
}

export interface ExpiryNotice {
  daysLeft: number;
  notify: boolean;
}

export function expiryNotice(expiresAt: Date, now: Date): ExpiryNotice {
  const remaining = expiresAt.getTime() - now.getTime();
  return {
    daysLeft: Math.floor(remaining / dayMs),
    notify: remaining < expiryWindowDays * dayMs,
  };
}
