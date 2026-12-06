import { describe, expect, it } from "vitest";
import { PAGE_CSP_TAG } from "./page-allow-list.js";
import { policyProblems } from "./page-network.js";
import { renderIndex } from "./page-index.js";
import { PAGE_START } from "./page-start.js";

const CHARSET = `<meta charset="utf-8">`;
const VIEWPORT = `<meta name="viewport" content="width=device-width, initial-scale=1">`;
const TITLE = `<title>Kore · decision</title>`;
const HEAD = `<head>${CHARSET}${VIEWPORT}${PAGE_CSP_TAG}${TITLE}</head>`;
const START = `<!doctype html><html lang="en">${HEAD}<body><main>x</main></body></html>`;

function refusedWith(html: string, reason: string): void {
  const problems = policyProblems(html);
  expect(problems).toContainEqual(expect.stringContaining(reason));
  expect(problems).toContainEqual(expect.stringContaining(PAGE_START));
}

describe("an element before head makes the browser start the body, so the page is refused", () => {
  it.each([
    ["a br", "<br>"],
    ["an hr", "<hr>"],
    ["a div", "<div>"],
  ])("refuses %s before head, and names it", (_, element) => {
    refusedWith(
      `<!doctype html><html lang="en">${element}${HEAD}<body>x</body></html>`,
      `${element} comes where the page needs <head>`,
    );
  });

  it("refuses an empty body before head, since the body starts before the head", () => {
    refusedWith(
      `<!doctype html><html lang="en"><body></body>${HEAD}</html>`,
      "<body> comes where the page needs <head>",
    );
  });

  it("refuses text before head, since the body would start on the text", () => {
    refusedWith(
      `<!doctype html><html lang="en">hello${HEAD}<body>x</body></html>`,
      "text comes where the page needs <head>",
    );
  });
});

describe("the start refuses a comment, a second doctype or a second head before the policy meta", () => {
  it("refuses a comment between the charset and the viewport, before the policy", () => {
    refusedWith(
      `<!doctype html><html lang="en"><head>${CHARSET}<!-- note -->${VIEWPORT}${PAGE_CSP_TAG}${TITLE}</head><body>x</body></html>`,
      "a comment comes where the page needs",
    );
  });

  it("refuses a second doctype before the html start tag", () => {
    refusedWith(
      `<!doctype html><!doctype html><html lang="en">${HEAD}<body>x</body></html>`,
      "a doctype comes where the page needs <html",
    );
  });

  it("refuses a second head before the policy meta", () => {
    refusedWith(
      `<!doctype html><html lang="en"><head>${CHARSET}<head>${VIEWPORT}${PAGE_CSP_TAG}${TITLE}</head><body>x</body></html>`,
      "<head> comes where the page needs",
    );
  });

  it("refuses a second head after the policy meta, which the page's skeleton forbids", () => {
    expect(
      policyProblems(
        `<!doctype html><html lang="en">${HEAD}<head>${TITLE}</head><body>x</body></html>`,
      ),
    ).toContainEqual(
      expect.stringContaining("the page has 2 <head> start tags"),
    );
  });
});

describe("the start refuses a page with no html or no head, and shows the required start", () => {
  it("refuses a page with no html start tag", () => {
    refusedWith(
      `<!doctype html>${HEAD}<body>x</body>`,
      "the page has no <html> start tag",
    );
  });

  it("refuses a page with no head start tag", () => {
    refusedWith(
      `<!doctype html><html lang="en">${CHARSET}${VIEWPORT}${PAGE_CSP_TAG}<body>x</body></html>`,
      "the page has no <head> start tag",
    );
  });

  it("refuses a page with no doctype, and names the html that came first", () => {
    refusedWith(
      `<html lang="en">${HEAD}<body>x</body></html>`,
      `<html lang="en"> comes where the page needs <!doctype html>`,
    );
  });

  it("refuses an html start tag with an attribute other than lang", () => {
    refusedWith(
      `<!doctype html><html class="x">${HEAD}<body>x</body></html>`,
      `<html class="x"> comes where the page needs <html lang="en">`,
    );
  });
});

describe("the meta pair may come in either order, and the page is then accepted", () => {
  it("accepts the charset before the viewport", () => {
    expect(policyProblems(START)).toEqual([]);
  });

  it("accepts the viewport before the charset", () => {
    const html = `<!doctype html><html lang="en"><head>${VIEWPORT}${CHARSET}${PAGE_CSP_TAG}${TITLE}</head><body><main>x</main></body></html>`;
    expect(policyProblems(html)).toEqual([]);
  });
});

describe("the skeleton refuses a second body, and anything between </head> and <body>", () => {
  it("refuses a second body start tag", () => {
    expect(
      policyProblems(
        `<!doctype html><html lang="en">${HEAD}<body>x</body><body>y</body></html>`,
      ),
    ).toEqual([expect.stringContaining("the page has 2 <body> start tags")]);
  });

  it("refuses a text node between </head> and <body>", () => {
    expect(
      policyProblems(
        `<!doctype html><html lang="en">${HEAD}stray<body>x</body></html>`,
      ),
    ).toEqual([
      expect.stringContaining("text comes between </head> and <body>"),
    ]);
  });
});

describe("the page the owner index generates passes the start rule", () => {
  it("accepts the index page, which starts with the required start", () => {
    expect(policyProblems(renderIndex([], new Set()))).toEqual([]);
  });
});
