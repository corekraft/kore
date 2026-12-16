import { describe, expect, it, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import {
  checkedPageVisit,
  redactedText,
  savePage,
  visitedPageOf,
} from "./signin-page.js";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
}));

const visit = {
  path: "/catalog",
  expectedText: "Now: Undercurrent cockpit. Next: the verdict bar.",
  saveTo: "/work/signin-page",
};

describe("checkedPageVisit", () => {
  it("refuses a page path with no leading slash, and names the path it was given", () => {
    expect(() => checkedPageVisit({ ...visit, path: "catalog" })).toThrow(
      "the page path must start with / , the path on the Service such as /catalog; got 'catalog'",
    );
  });

  it("refuses an empty expected text, since an empty text matches every page", () => {
    expect(() => checkedPageVisit({ ...visit, expectedText: "" })).toThrow(
      "the expected text must not be empty, because an empty text matches every page",
    );
  });

  it("accepts a path that starts with a slash and a text the page can show", () => {
    expect(checkedPageVisit(visit)).toEqual(visit);
  });
});

describe("redactedText", () => {
  it("keeps the password out of the text the page shows", () => {
    const text = redactedText("Now: x. Signed in as Qx3-operator_pw-Rt8", [
      "Qx3-operator_pw-Rt8",
    ]);
    expect(text).not.toContain("Qx3-operator_pw-Rt8");
    expect(text).toContain("Now: x.");
  });

  it("keeps a token-shaped string out of the text the page shows", () => {
    const token = [
      "eyJhbGciOiJSUzI1NiJ9",
      "eyJzdWIiOiJrb3JlIn0",
      "c2lnbmF0dXJl",
    ].join(".");
    expect(redactedText(`Token ${token} shown`, [])).not.toContain(token);
  });
});

describe("savePage", () => {
  it("saves the screenshot and the visible text under the directory the caller gives", async () => {
    await savePage(
      visit.saveTo,
      { text: visit.expectedText, screenshot: "iVBORw0KGgo=" },
      [],
    );
    expect(mkdir).toHaveBeenCalledWith(visit.saveTo, { recursive: true });
    expect(writeFile).toHaveBeenCalledWith(
      `${visit.saveTo}/screenshot.png`,
      Buffer.from("iVBORw0KGgo=", "base64"),
    );
    expect(writeFile).toHaveBeenCalledWith(
      `${visit.saveTo}/visible-text.txt`,
      visit.expectedText,
      "utf8",
    );
  });

  it("names the screenshot file with a fixed name, so no password or path value reaches the file name", async () => {
    await savePage(visit.saveTo, { text: "pw Qx3-pw", screenshot: "AA" }, [
      "Qx3-pw",
    ]);
    const screenshotPaths = vi
      .mocked(writeFile)
      .mock.calls.map((call) => call[0])
      .filter((path) => typeof path === "string" && path.endsWith(".png"));
    expect(screenshotPaths).toEqual([`${visit.saveTo}/screenshot.png`]);
    expect(screenshotPaths.join("")).not.toContain("Qx3-pw");
  });

  it("saves only the redacted text, so the file never holds the password", async () => {
    await savePage(visit.saveTo, { text: "pw Qx3-pw", screenshot: "" }, [
      "Qx3-pw",
    ]);
    expect(writeFile).toHaveBeenCalledWith(
      `${visit.saveTo}/visible-text.txt`,
      "pw [REDACTED]",
      "utf8",
    );
  });
});

describe("visitedPageOf", () => {
  it("refuses a browser reply with no page text and screenshot, naming the page check", () => {
    expect(() => visitedPageOf({ assertions: [] })).toThrow(
      "no page text and screenshot for the page it was asked to open; run the check again, and if it keeps failing, read the browser output for the page path",
    );
  });

  it("returns the page text and screenshot the browser printed", () => {
    expect(
      visitedPageOf({ assertions: [], page: { text: "Hi", screenshot: "AA" } }),
    ).toEqual({ text: "Hi", screenshot: "AA" });
  });
});
