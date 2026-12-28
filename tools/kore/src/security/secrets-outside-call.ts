export const outsideCallLimitMilliseconds = 5_000;

export function limitedFetch(
  input: string,
  init: RequestInit = {},
  limitMilliseconds = outsideCallLimitMilliseconds,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limitMilliseconds);
  return fetch(input, { ...init, signal: controller.signal }).finally(() =>
    clearTimeout(timer),
  );
}
