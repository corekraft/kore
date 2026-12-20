import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { flagAdapter, type ReadFlagsYaml } from "./flag-adapter.js";
import { httpTransport } from "./http-transport.js";
import { undercurrentAdapter } from "./undercurrent-adapter.js";

export type { ReadFlagsYaml } from "./flag-adapter.js";

export type AdapterFor = (product: string) => ProductAdapter;

export interface ProductEndpoint {
  baseUrl: string;
  path: string;
  token: () => string;
}

export type ProductEndpoints = Readonly<
  Record<string, ProductEndpoint | undefined>
>;

function unwired(product: string): { cause: string; nextStep: string } {
  return {
    cause: `The product ${product} has no transport yet, so the deploy step cannot reach it.`,
    nextStep: `Give ${product} a transport in its product adapter, then run the deploy again.`,
  };
}

export const unwiredAdapter: ProductAdapter = {
  async attach(request) {
    return { kind: "unreachable", ...unwired(request.product) };
  },
  async withdraw(request) {
    const { cause, nextStep } = unwired(request.product);
    throw new AdapterUnreachable(cause, nextStep);
  },
};

const noFlagsYaml: ReadFlagsYaml = async () => {
  throw new Error(
    "The deploy hook has no reader for flags.yaml, so it cannot send the flag service its file. Give the deploy hook a readFlagsYaml, then run the deploy again.",
  );
};

export function adapterForDeps(
  endpoints: ProductEndpoints | undefined,
  readFlagsYaml: ReadFlagsYaml = noFlagsYaml,
): AdapterFor {
  if (endpoints === undefined) {
    return () => unwiredAdapter;
  }
  return adapterForEndpoints(endpoints, fetch, readFlagsYaml);
}

export function adapterForEndpoints(
  endpoints: ProductEndpoints,
  send: typeof fetch,
  readFlagsYaml: ReadFlagsYaml,
): AdapterFor {
  return (product) => {
    const endpoint = endpoints[product];
    if (endpoint === undefined) {
      return unwiredAdapter;
    }
    const transport = httpTransport(endpoint.baseUrl, endpoint.token, send);
    if (product === "undercurrent") {
      return undercurrentAdapter(transport, endpoint.path);
    }
    if (product === "flags") {
      return flagAdapter(transport, endpoint.path, readFlagsYaml);
    }
    return unwiredAdapter;
  };
}
