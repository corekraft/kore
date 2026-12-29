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
  keep(token: SuborgApiToken): { readonly suborgStore: string };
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

export const globexToken: SuborgApiToken = {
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
  { name: "billing-report-job", token: acmeToken },
  { name: "reporting-job", token: globexToken },
  { name: "audit-job", token: acmeAuditToken },
  { name: "ledger-job", token: globexBillingToken },
];

export const keepsRuleStore: SuborgTokenStore = {
  keep(token) {
    return { suborgStore: `suborg-${token.suborg}` };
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

export const breaksOwnStoreRuleStore: SuborgTokenStore = {
  ...keepsRuleStore,
  keep() {
    return { suborgStore: "shared" };
  },
};

export const breaksAcmeStoreRuleStore: SuborgTokenStore = {
  ...keepsRuleStore,
  keep() {
    return { suborgStore: `suborg-${acmeSuborg}` };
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

export const breaksFirstConsumerOnlyStore: SuborgTokenStore = {
  ...keepsRuleStore,
  rotate(token, all) {
    const own = all.filter(
      (consumer) =>
        consumer.token.suborg === token.suborg &&
        consumer.token.name === token.name,
    );
    return { rolled: own.slice(0, 1).map((consumer) => consumer.name) };
  },
};

export const breaksGlobexSuborgRuleStore: SuborgTokenStore = {
  ...keepsRuleStore,
  use(token, suborg) {
    if (token.suborg === globexSuborg) {
      return { accepted: true };
    }
    return keepsRuleStore.use(token, suborg);
  },
};

export const breaksFixedRolledListStore: SuborgTokenStore = {
  ...keepsRuleStore,
  rotate() {
    return { rolled: ["billing-job", "billing-report-job"] };
  },
};

export function assertKeptInOwnStore(store: SuborgTokenStore): void {
  for (const token of [acmeToken, globexToken]) {
    const { suborgStore } = store.keep(token);
    assert.equal(
      suborgStore,
      `suborg-${token.suborg}`,
      `the API token of suborg ${token.suborg} is kept in ${suborgStore}, not in the suborg store of ${token.suborg}`,
    );
    assert.equal(
      suborgStore.includes(token.value),
      false,
      "the suborg store name holds the API token value",
    );
  }
}

export function assertRefusesOtherSuborg(store: SuborgTokenStore): void {
  const directions = [
    { token: acmeToken, otherSuborg: globexSuborg },
    { token: globexToken, otherSuborg: acmeSuborg },
  ];
  for (const { token, otherSuborg } of directions) {
    const own = store.use(token, token.suborg);
    assert.equal(
      own.accepted,
      true,
      `an API token of suborg ${token.suborg} was refused for its own suborg`,
    );
    const other = store.use(token, otherSuborg);
    if (other.accepted) {
      assert.fail(
        `an API token of suborg ${token.suborg} was accepted for suborg ${otherSuborg}`,
      );
    }
    assert.ok(
      other.message.includes(token.suborg),
      `the refusal of an API token of suborg ${token.suborg} does not name its suborg`,
    );
    assert.equal(
      other.message.includes(token.value),
      false,
      "the refusal repeats the API token value",
    );
  }
}

const consumerNamesOfToken: readonly {
  readonly token: SuborgApiToken;
  readonly names: readonly string[];
}[] = [
  { token: acmeToken, names: ["billing-job", "billing-report-job"] },
  { token: globexToken, names: ["reporting-job"] },
];

export function assertRotationRollsOnlyConsumers(
  store: SuborgTokenStore,
): void {
  for (const { token, names } of consumerNamesOfToken) {
    const { rolled } = store.rotate(token, consumers);
    for (const name of names) {
      assert.ok(
        rolled.includes(name),
        `the rotation of the API token of suborg ${token.suborg} did not roll its consumer ${name}`,
      );
    }
    for (const name of rolled) {
      assert.ok(
        names.includes(name),
        `the rotation of the API token of suborg ${token.suborg} rolled ${name}, which is not its consumer`,
      );
    }
  }
}
