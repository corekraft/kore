export const outsideCallLimitMilliseconds = 5_000;

const noBodyStatuses = new Set([204, 205, 304]);

export async function limitedFetch(
  input: string,
  init: RequestInit = {},
  limitMilliseconds = outsideCallLimitMilliseconds,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limitMilliseconds);
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const body = noBodyStatuses.has(response.status)
      ? null
      : await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } finally {
    clearTimeout(timer);
  }
}
