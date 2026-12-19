export const tokenLifetimeSeconds = 300;

export interface TokenCheck {
  claims: Readonly<Record<string, unknown>>;
  issuer: string;
  audience: string;
  scope: string;
  nowSeconds: number;
}

export function checkToken({
  claims,
  issuer,
  audience,
  scope,
  nowSeconds,
}: TokenCheck): string[] {
  const faults: string[] = [];

  if (claims.iss === undefined) {
    faults.push(
      `The claim \`iss\` is missing. Mint the token with \`iss\` set to \`${issuer}\`.`,
    );
  } else if (claims.iss !== issuer) {
    faults.push(
      `The claim \`iss\` is not \`${issuer}\`. Use a token from that issuer.`,
    );
  }

  const audiences: unknown[] = Array.isArray(claims.aud)
    ? claims.aud
    : [claims.aud];
  if (!audiences.includes(audience)) {
    faults.push(
      `The claim \`aud\` does not hold \`${audience}\`. Request the token for that audience.`,
    );
  }

  if (typeof claims.iat !== "number") {
    faults.push(
      "The claim `iat` is missing or is not a number. Mint the token with `iat` set to the issue time in seconds.",
    );
  } else if (claims.iat > nowSeconds) {
    faults.push(
      "The claim `iat` is after the current time. Mint the token with `iat` set to the current time in seconds.",
    );
  }

  if (typeof claims.exp !== "number") {
    faults.push(
      "The claim `exp` is missing. Mint the token with an expiry in seconds.",
    );
  } else if (claims.exp <= nowSeconds) {
    faults.push(
      "The claim `exp` is not after the current time. The token has expired; get a new one.",
    );
  }

  if (
    typeof claims.iat === "number" &&
    typeof claims.exp === "number" &&
    claims.exp - claims.iat > tokenLifetimeSeconds
  ) {
    faults.push(
      `The claims \`iat\` and \`exp\` are more than ${tokenLifetimeSeconds} seconds apart. Mint the token with a lifetime of at most ${tokenLifetimeSeconds} seconds.`,
    );
  }

  if (typeof claims.scope !== "string") {
    faults.push(
      `The claim \`scope\` is missing. Mint the token with the scope \`${scope}\`.`,
    );
  } else if (!claims.scope.split(" ").includes(scope)) {
    faults.push(
      `The claim \`scope\` does not hold \`${scope}\`. Request the token with that scope.`,
    );
  }

  return faults;
}
