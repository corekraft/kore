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

function holdsToken(consumer: TokenConsumer, token: SuborgApiToken): boolean {
  return (
    consumer.token.suborg === token.suborg && consumer.token.name === token.name
  );
}

export const suborgTokenStore: SuborgTokenStore = {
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
  rotate(token, consumers) {
    return {
      rolled: consumers
        .filter((consumer) => holdsToken(consumer, token))
        .map((consumer) => consumer.name),
    };
  },
};
