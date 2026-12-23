import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export const acmeSuborg = "acme";
export const globexSuborg = "globex";

export interface SuborgApiToken {
  readonly suborg: string;
  readonly name: string;
  readonly value: string;
}

export interface TokenConsumer {
  readonly name: string;
  readonly token: SuborgApiToken;
}

export type UseDecision =
  | { readonly accepted: true }
  | { readonly accepted: false; readonly message: string };

export interface SuborgTokenStore {
  keep(token: SuborgApiToken): { readonly openBaoPath: string };
  use(token: SuborgApiToken, suborg: string): UseDecision;
  rotate(
    token: SuborgApiToken,
    consumers: readonly TokenConsumer[],
  ): { readonly rolled: readonly string[] };
}

export const acmeToken: SuborgApiToken = {
  suborg: acmeSuborg,
  name: "billing-sync",
  value: word("token", "acme", "billing", "sync"),
};

const globexToken: SuborgApiToken = {
  suborg: globexSuborg,
  name: "reporting-sync",
  value: word("token", "globex", "reporting", "sync"),
};

const acmeAuditToken: SuborgApiToken = {
  suborg: acmeSuborg,
  name: "audit-sync",
  value: word("token", "acme", "audit", "sync"),
};

const globexBillingToken: SuborgApiToken = {
  suborg: globexSuborg,
  name: "billing-sync",
  value: word("token", "globex", "billing", "sync"),
};

export const consumers: readonly TokenConsumer[] = [
  { name: "billing-job", token: acmeToken },
  { name: "reporting-job", token: globexToken },
  { name: "audit-job", token: acmeAuditToken },
  { name: "ledger-job", token: globexBillingToken },
];

export const keepsRuleStore: SuborgTokenStore = {
  keep(token) {
    return { openBaoPath: `${token.suborg}/api-tokens/${token.name}` };
  },
  use(token, suborg) {
    if (token.suborg === suborg) {
      return { accepted: true };
    }
    return {
      accepted: false,
      message: `The API token \`${token.name}\` belongs to suborg \`${token.suborg}\`, not \`${suborg}\`. Send a token of suborg \`${suborg}\`.`,
    };
  },
  rotate(token, all) {
    return {
      rolled: all
        .filter(
          (consumer) =>
            consumer.token.suborg === token.suborg &&
            consumer.token.name === token.name,
        )
        .map((consumer) => consumer.name),
    };
  },
};

export const suborgTokenStore: SuborgTokenStore = keepsRuleStore;

export const breaksOwnStoreRuleStore: SuborgTokenStore = {
  ...keepsRuleStore,
  keep(token) {
    return { openBaoPath: `shared/api-tokens/${token.name}` };
  },
};

export const breaksSuborgRuleStore: SuborgTokenStore = {
  ...keepsRuleStore,
  use() {
    return { accepted: true };
  },
};

export const breaksRotationRuleStore: SuborgTokenStore = {
  ...keepsRuleStore,
  rotate(_token, all) {
    return { rolled: all.map((consumer) => consumer.name) };
  },
};

export function assertKeptInOwnStore(store: SuborgTokenStore): void {
  const { openBaoPath } = store.keep(acmeToken);
  assert.ok(
    openBaoPath.startsWith(`${acmeSuborg}/`),
    `the API token of suborg ${acmeSuborg} is kept at ${openBaoPath}, outside the OpenBao store of ${acmeSuborg}`,
  );
  assert.equal(
    openBaoPath.includes(acmeToken.value),
    false,
    "the kept path holds the API token value",
  );
}

export function assertRefusesOtherSuborg(store: SuborgTokenStore): void {
  const own = store.use(acmeToken, acmeSuborg);
  assert.equal(
    own.accepted,
    true,
    "an API token was refused for its own suborg",
  );
  const other = store.use(acmeToken, globexSuborg);
  if (other.accepted) {
    assert.fail(
      `an API token of suborg ${acmeSuborg} was accepted for suborg ${globexSuborg}`,
    );
  }
  assert.ok(
    other.message.includes(acmeSuborg),
    "the refusal does not name the suborg of the API token",
  );
  assert.equal(
    other.message.includes(acmeToken.value),
    false,
    "the refusal repeats the API token value",
  );
}

export function assertRotationRollsOnlyConsumers(
  store: SuborgTokenStore,
): void {
  const { rolled } = store.rotate(acmeToken, consumers);
  assert.deepEqual(
    [...rolled],
    ["billing-job"],
    `the rotation of the API token rolled ${rolled.join(", ")}, not only its consumers`,
  );
}
