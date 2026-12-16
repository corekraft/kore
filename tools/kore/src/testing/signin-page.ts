import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface SignInPageVisit {
  path: string;
  expectedText: string;
  saveTo: string;
}

export interface VisitedPage {
  text: string;
  screenshot: string;
}

const tokenShape = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;

export function checkedPageVisit(visit: SignInPageVisit): SignInPageVisit {
  if (!visit.path.startsWith("/")) {
    throw new Error(
      `the page path must start with / , the path on the Service such as /catalog; got '${visit.path}'`,
    );
  }
  if (visit.expectedText === "") {
    throw new Error(
      "the expected text must not be empty, because an empty text matches every page; give a line the page shows",
    );
  }
  return visit;
}

export function visitedPageOf(reply: unknown): VisitedPage {
  const page = isRecord(reply) ? reply.page : undefined;
  if (
    isRecord(page) &&
    typeof page.text === "string" &&
    typeof page.screenshot === "string"
  ) {
    return { text: page.text, screenshot: page.screenshot };
  }
  throw new Error(
    "the sign-in check printed no page text and screenshot for the page it was asked to open; run the check again, and if it keeps failing, read the browser output for the page path",
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function redactedText(text: string, secrets: readonly string[]): string {
  const withoutSecrets = secrets
    .filter((secret) => secret !== "")
    .reduce((out, secret) => out.replaceAll(secret, "[REDACTED]"), text);
  return withoutSecrets.replace(tokenShape, "[REDACTED]");
}

export async function savePage(
  directory: string,
  page: VisitedPage,
  secrets: readonly string[],
): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "screenshot.png"),
    Buffer.from(page.screenshot, "base64"),
  );
  await writeFile(
    join(directory, "visible-text.txt"),
    redactedText(page.text, secrets),
    "utf8",
  );
}
