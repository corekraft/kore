import { request } from "node:https";

export interface OtlpRequest {
  url: string;
  ca: string;
  method: "POST";
  headers: Record<string, string>;
  body: string;
}

export interface OtlpResponse {
  status: number;
  body: string;
}

export type OtlpTransport = (request: OtlpRequest) => Promise<OtlpResponse>;

export interface OtlpNameOptions {
  url: string;
  ca: string;
  signal: "traces" | "logs" | "metrics";
  payload: object;
  transport?: OtlpTransport;
}

function httpsTransport(req: OtlpRequest): Promise<OtlpResponse> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      req.url,
      {
        method: req.method,
        headers: {
          ...req.headers,
          "Content-Length": Buffer.byteLength(req.body),
        },
        ca: req.ca,
        rejectUnauthorized: true,
        timeout: 30000,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    outgoing.once("timeout", () =>
      outgoing.destroy(new Error("OTLP request timed out")),
    );
    outgoing.once("error", reject);
    outgoing.end(req.body);
  });
}

export async function postOtlpToName(options: OtlpNameOptions): Promise<void> {
  const { url, ca, signal, payload, transport = httpsTransport } = options;
  let response: OtlpResponse;
  try {
    response = await transport({
      url: `${url}/v1/${signal}`,
      ca,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `could not reach ${url} for OTLP ${signal} (${cause}); check that HTTPRoute otlp in observability is Accepted by the shared Gateway's https-platform listener, and that the local CA is trusted`,
    );
  }
  if (response.status < 200 || response.status > 299) {
    throw new Error(
      `Collector rejected OTLP ${signal}: ${response.status} ${response.body}`,
    );
  }
}
