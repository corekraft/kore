export interface VersionTarget {
  suborg: string;
  service: string;
  name: string;
}

export interface VersionRefusal {
  status: 412;
  error: string;
}

export function parseVersion(ifMatch: string): number | undefined {
  const bare = /^"(.*)"$/.exec(ifMatch)?.[1] ?? ifMatch;
  return /^[1-9][0-9]*$/.test(bare) ? Number(bare) : undefined;
}

export function versionRefusal(
  target: VersionTarget,
  ifMatch: string | undefined,
  current: number | undefined,
  expected: number | undefined,
): VersionRefusal | undefined {
  const { suborg, service, name } = target;
  if (expected === undefined) {
    return {
      status: 412,
      error: `The If-Match header must be the current version number of ${service}/${name}, such as 3, and not \`${ifMatch}\`. Read the number with GET /v1/suborgs/${suborg}/secrets, then send the delete again.`,
    };
  }
  if (current === undefined) {
    return {
      status: 412,
      error: `${service}/${name} has no current version, so no If-Match header can match it. Check the name with GET /v1/suborgs/${suborg}/secrets.`,
    };
  }
  if (expected !== current) {
    return {
      status: 412,
      error: `The If-Match version does not match the current version of ${service}/${name}. Read the current version with GET /v1/suborgs/${suborg}/secrets, then send the delete again with it.`,
    };
  }
  return undefined;
}
