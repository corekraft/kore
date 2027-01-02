import { QueryClient } from '@tanstack/react-query';
import { FLAGS_RETRY_FLAG } from './flags';

export const FAILED_READ_RETRY_MS = 30_000;

export function retryFailedRead(query: {
  readonly state: { readonly status: string; readonly data: readonly string[] | undefined };
}): number | false {
  const failed = query.state.status === 'error' && query.state.data !== undefined;
  const retry = failed && query.state.data.includes(FLAGS_RETRY_FLAG);
  return retry ? FAILED_READ_RETRY_MS : false;
}

export const FAILED_READ_RETRY_MS = 30_000;

type ReadState = { readonly state: { readonly status: string; readonly data: unknown } };

export function retryFailedRead({ state }: ReadState): number | false {
  return state.status === 'error' && state.data === undefined ? FAILED_READ_RETRY_MS : false;
}

export function createQueryClient(): QueryClient {
  const options = { retry: false, networkMode: 'always' } as const;
  return new QueryClient({ defaultOptions: { queries: options, mutations: options } });
}
