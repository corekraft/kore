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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  const act = claims.act;
  const sub = typeof claims.sub === "string" ? claims.sub : undefined;

  if (act === undefined) {
    if (claims.sub !== agentId) {
      faults.push(
        `The claim \`sub\` is \`${String(claims.sub)}\`, not the agent \`${agentId}\`. A token of an agent that acts alone must hold the agent id in \`sub\`. Mint the token for the agent \`${agentId}\`.`,
      );
    }
    return { faults, person: undefined, agent: agentId };
  }

  if (!isRecord(act) || typeof act.sub !== "string") {
    faults.push(
      'The claim `act` is not an object with a string `sub`. Mint the token with `act` set to `{ "sub": "<agent id>" }`.',
    );
  } else {
    if (act.sub !== agentId) {
      faults.push(
        `The claim \`act.sub\` is \`${act.sub}\`, not the agent \`${agentId}\`. Mint the token for the agent \`${agentId}\`.`,
      );
    }

    if (act.act !== undefined) {
      faults.push(
        "The claim `act` is nested inside `act`. Kore allows one acting agent only. Mint the token with a single `act` object.",
      );
    }
  }

  if (sub === undefined || sub === "") {
    faults.push(
      "The claim `sub` is missing or is not a non-empty string. Mint the token with the person id in `sub`.",
    );
  }

  const person = faults.length === 0 ? sub : undefined;
  return { faults, person, agent: agentId };
}
