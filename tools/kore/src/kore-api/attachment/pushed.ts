import type { Answer } from "./attach.js";

export interface Transport {
  post(
    path: string,
    key: string,
    body: unknown,
  ): Promise<{ status: number | null; body: unknown }>;
}

export function attachmentRequestKey(
  member: string,
  environment: string,
): string {
  return [member, environment]
    .map((part) => encodeURIComponent(part))
    .join("/");
}

const unreachableNextStep =
  "Check that the product is running and reachable from this host, then run the attach again.";

export function answerFromStatus(status: number | null, body: unknown): Answer {
  if (status === null) {
    return {
      kind: "unreachable",
      cause: "The product did not answer before the timeout.",
      nextStep: unreachableNextStep,
    };
  }
  if (status >= 200 && status <= 299) {
    return { kind: "accepted" };
  }
  if (status >= 400 && status <= 499) {
    return {
      kind: "refused",
      reason: reasonFrom(body),
      nextStep:
        "Fix the request as the reason says, then run the attach again.",
    };
  }
  return {
    kind: "unreachable",
    cause: `The product answered with status ${status}, which is not an answer to the attach request.`,
    nextStep: unreachableNextStep,
  };
}

function reasonFrom(body: unknown): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "reason" in body &&
    typeof body.reason === "string" &&
    body.reason !== ""
  ) {
    return body.reason;
  }
  return "The product refused the attach request and its reply gave no reason.";
}
