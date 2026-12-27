export const reaches = ["internal", "public"] as const;
export const callers = ["user", "system", "agent", "none"] as const;

export type Reach = (typeof reaches)[number];
export type Caller = (typeof callers)[number];

export interface AccessEntry {
  reach: Reach;
  caller: Caller;
}

export interface ParsedAccess {
  entries: AccessEntry[];
  errors: string[];
}

export interface AccessManifest {
  spec: { components: Record<string, { access?: unknown }> };
}

export function parseAccess(value: unknown): ParsedAccess {
  if (value === undefined) {
    return { entries: [{ reach: "internal", caller: "user" }], errors: [] };
  }
  if (typeof value === "string") {
    return parseList([value]);
  }
  if (Array.isArray(value)) {
    return parseList(value);
  }
  return {
    entries: [],
    errors: [
      'The value is not a string or a list. Write one entry such as "internal-user", or a list of entries such as ["internal-user", "public-user"].',
    ],
  };
}

export function accessErrors({
  file,
  manifest,
}: {
  file: string;
  manifest: AccessManifest;
}): string[] {
  return Object.entries(manifest.spec.components).flatMap(([name, component]) =>
    parseAccess(component.access).errors.map(
      (error) => `${file}: spec.components.${name}.access: ${error}`,
    ),
  );
}

export function reachOf(entries: AccessEntry[]): Reach {
  return entries.some((entry) => entry.reach === "public")
    ? "public"
    : "internal";
}

export function accessFromGateway(
  gateway: "internal" | "external",
): AccessEntry {
  return gateway === "internal"
    ? { reach: "internal", caller: "user" }
    : { reach: "public", caller: "user" };
}

export function serviceAccessFieldOn(
  features: Record<string, unknown>,
): boolean {
  return features["service-access-field"] === true;
}

function parseList(items: unknown[]): ParsedAccess {
  if (items.length === 0) {
    return {
      entries: [],
      errors: [
        'The list is empty. Write at least one entry such as "internal-user", or remove the access field so the default "internal-user" applies.',
      ],
    };
  }
  const entries: AccessEntry[] = [];
  const errors: string[] = [];
  const written = new Set<string>();
  for (const item of items) {
    const entry = parseEntry(item, errors);
    if (entry === undefined) {
      continue;
    }
    const text = `${entry.reach}-${entry.caller}`;
    if (written.has(text)) {
      errors.push(
        `The entry "${text}" is repeated. Remove the second "${text}" entry.`,
      );
      continue;
    }
    written.add(text);
    entries.push(entry);
  }
  errors.push(...noneConflicts(entries));
  return { entries, errors };
}

function parseEntry(item: unknown, errors: string[]): AccessEntry | undefined {
  const text = typeof item === "string" ? item : undefined;
  const dash = text === undefined ? -1 : text.indexOf("-");
  if (text === undefined || dash <= 0 || dash === text.length - 1) {
    errors.push(
      `The entry ${JSON.stringify(item) ?? String(item)} is not written as reach-caller. Write one reach, a hyphen and one caller, such as "internal-user".`,
    );
    return undefined;
  }
  const reach = text.slice(0, dash);
  const caller = text.slice(dash + 1);
  if (!isReach(reach)) {
    errors.push(
      `The entry "${text}" has an unknown reach "${reach}". Use one of these reaches: ${reaches.join(", ")}.`,
    );
    return undefined;
  }
  if (!isCaller(caller)) {
    errors.push(
      `The entry "${text}" has an unknown caller "${caller}". Use one of these callers: ${callers.join(", ")}.`,
    );
    return undefined;
  }
  return { reach, caller };
}

function noneConflicts(entries: AccessEntry[]): string[] {
  return reaches.flatMap((reach) => {
    const sameReach = entries.filter((entry) => entry.reach === reach);
    if (sameReach.length < 2 || !sameReach.some((e) => e.caller === "none")) {
      return [];
    }
    return [
      `The entry "${reach}-none" sits with another ${reach} entry. none stands alone for its reach. Write "${reach}-none" by itself, or remove it and keep the ${reach} entries that name a caller.`,
    ];
  });
}

const reachNames: readonly string[] = reaches;
const callerNames: readonly string[] = callers;

function isReach(value: string): value is Reach {
  return reachNames.includes(value);
}

function isCaller(value: string): value is Caller {
  return callerNames.includes(value);
}
