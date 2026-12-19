import { checkToken } from "./identity-token-check.js";

export interface ExchangedTokenCheck {
  claims: Readonly<Record<string, unknown>>;
  issuer: string;
  audience: string;
  scope: string;
  nowSeconds: number;
  agentId: string;
}

export interface ExchangedTokenResult {
  faults: string[];
  person: string | undefined;
  agent: string;
}

export function checkExchangedToken({
  claims,
  issuer,
  audience,
  scope,
  nowSeconds,
  agentId,
}: ExchangedTokenCheck): ExchangedTokenResult {
  const faults = checkToken({ claims, issuer, audience, scope, nowSeconds });
  const sub = claims.sub;
  const azp = claims.azp;

  if (claims.act !== undefined) {
    faults.push(
      "Kore does not use act. Read the person in sub and the agent in azp.",
    );
  }

  if (azp === undefined) {
    if (sub !== agentId) {
      faults.push(
        `The claim \`sub\` is \`${String(sub)}\`, not the agent \`${agentId}\`. A token of an agent that acts alone must hold the agent id in \`sub\`. Mint the token for the agent \`${agentId}\`.`,
      );
    }
    return { faults, person: undefined, agent: agentId };
  }

  if (azp !== agentId) {
    faults.push(
      `The claim \`azp\` is ${JSON.stringify(azp)}, not the agent \`${agentId}\`. Mint the token from the agent \`${agentId}\`.`,
    );
  }

  if (typeof sub !== "string" || sub === "") {
    faults.push(
      "The claim `sub` is missing or is not a non-empty string. Mint the token with the person id in `sub`.",
    );
  } else if (sub === agentId) {
    faults.push(
      `The claim \`sub\` is the agent \`${agentId}\`. A token that an agent holds for a person must hold the person's id in \`sub\`.`,
    );
  }

  const person =
    faults.length === 0 && typeof sub === "string" ? sub : undefined;
  return { faults, person, agent: agentId };
}
