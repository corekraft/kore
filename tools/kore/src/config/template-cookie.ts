function sessionCookieKeys(properties: string): Map<string, string> {
  const keys = new Map<string, string>();
  const lines = properties.split("\n");
  const start = lines.indexOf("      cookie:");
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (line.trim() !== "" && !/^ {8}\S/.test(line)) {
      break;
    }
    const pair = /^ {8}([\w-]+): (\S+)$/.exec(line);
    if (pair?.[1] !== undefined && pair[2] !== undefined) {
      keys.set(pair[1], pair[2]);
    }
  }
  return keys;
}

export function sessionCookieViolations(properties: string): string[] {
  const cookie = sessionCookieKeys(properties);
  const violations: string[] = [];
  if (cookie.get("http-only") !== "true") {
    violations.push("HttpOnly is not set to true");
  }
  if (cookie.get("secure") !== "true") {
    violations.push("Secure is not set to true");
  }
  const sameSite = cookie.get("same-site")?.toLowerCase();
  if (sameSite !== "lax" && sameSite !== "strict") {
    violations.push("SameSite is not lax or strict");
  }
  if (/^\s*domain:/m.test(properties) || /Domain=/i.test(properties)) {
    violations.push("a Domain is set; the cookie must be host-only");
  }
  return violations;
}
