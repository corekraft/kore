import { QueryClient } from '@tanstack/react-query';

export const FAILED_READ_RETRY_MS = 30_000;

type ReadState = { readonly state: { readonly status: string; readonly data: unknown } };

export function retryFailedRead({ state }: ReadState): number | false {
  return state.status === 'error' && state.data === undefined ? FAILED_READ_RETRY_MS : false;
}

export function createQueryClient(): QueryClient {
  const options = { retry: false, networkMode: 'always' } as const;
  return new QueryClient({ defaultOptions: { queries: options, mutations: options } });
}
