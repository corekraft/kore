import { describe, expect, it } from "vitest";
import { PAGE_CSP, PAGE_CSP_TAG } from "./page-allow-list.js";
import { networkLoads, policyProblems } from "./page-network.js";

const PAGE_WITH_TAG = `<!doctype html><html><head>${PAGE_CSP_TAG}</head><body><main>x</main></body></html>`;
const MISSING = "add this exact tag";

describe("a decision page carries the exact Content-Security-Policy meta", () => {
  it("accepts the exact tag, as the only policy meta in the page", () => {
    expect(networkLoads(PAGE_CSP_TAG)).toEqual([]);
    expect(policyProblems(PAGE_WITH_TAG)).toEqual([]);
  });

  it("refuses a page without the tag, and the message says to add this exact tag", () => {
    expect(
      policyProblems("<!doctype html><html><head></head><body>x</body></html>"),
    ).toEqual([expect.stringContaining(MISSING)]);
    expect(
      policyProblems("<!doctype html><html><head></head><body>x</body></html>"),
    ).toEqual([expect.stringContaining(PAGE_CSP_TAG)]);
  });

  it("refuses a second copy of the tag, and says to keep exactly one", () => {
    expect(
      policyProblems(
        `<html><head>${PAGE_CSP_TAG}${PAGE_CSP_TAG}</head></html>`,
      ),
    ).toEqual([expect.stringContaining("keep exactly one")]);
  });

  it("passes two copies through the per-element check, so the count alone refuses them", () => {
    expect(networkLoads(`${PAGE_CSP_TAG}${PAGE_CSP_TAG}`)).toEqual([]);
  });
});

const WEAKENED = [
  {
    form: "a default-src of *",
    content:
      "default-src *; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
  },
  {
    form: "an img-src that allows every host",
    content:
      "default-src 'none'; style-src 'unsafe-inline'; img-src *; base-uri 'none'; form-action 'none'",
  },
  {
    form: "a style-src that allows a host",
    content:
      "default-src 'none'; style-src 'unsafe-inline' https:; img-src data:; base-uri 'none'; form-action 'none'",
  },
  {
    form: "a script-src that allows inline script",
    content:
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
  },
  {
    form: "no base-uri",
    content:
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'",
  },
  {
    form: "no form-action",
    content:
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'",
  },
  {
    form: "an upper-case keyword",
    content:
      "default-src 'NONE'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
  },
  {
    form: "an extra source at the end",
    content: `${PAGE_CSP} https://example.com`,
  },
];

describe("a decision page refuses a different or weakened policy", () => {
  it.each(WEAKENED)(
    "refuses $form, which the exact policy does not allow",
    ({ content }) => {
      const html = `<meta http-equiv="Content-Security-Policy" content="${content}">`;
      expect(networkLoads(html)).toContainEqual(
        expect.stringContaining("other than the page's exact policy"),
      );
      expect(policyProblems(html)).toEqual([expect.stringContaining(MISSING)]);
    },
  );

  it.each([
    "Content-Security-Policy-Report-Only",
    "content-security-policy",
    "X-Content-Security-Policy",
  ])(
    "refuses http-equiv=%s, since only the exact Content-Security-Policy name is allowed",
    (name) => {
      const html = `<meta http-equiv="${name}" content="${PAGE_CSP}">`;
      expect(networkLoads(html)).toContainEqual(
        expect.stringContaining("uses http-equiv,"),
      );
    },
  );
});

describe("a decision page still refuses a meta refresh, with the policy tag present", () => {
  it("refuses a refresh that sends the reader elsewhere, beside the exact policy", () => {
    const html = `${PAGE_CSP_TAG}<meta http-equiv="refresh" content="0; url=https://example.com/">`;
    expect(networkLoads(html)).toContainEqual(
      expect.stringContaining("uses http-equiv,"),
    );
  });
});
