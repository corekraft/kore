import { describe, expect, it } from "vitest";
import { PAGE_CSP, PAGE_CSP_TAG } from "./page-allow-list.js";
import { networkLoads, policyProblems } from "./page-network.js";
import { PAGE_START } from "./page-start.js";

const PAGE_WITH_TAG = `<!doctype html><html><head>${PAGE_CSP_TAG}</head><body><main>x</main></body></html>`;
const MISSING = "the page has no Content-Security-Policy meta";

describe("a decision page carries the exact Content-Security-Policy meta", () => {
  it("accepts the exact tag, as the only policy meta in the page", () => {
    expect(networkLoads(PAGE_CSP_TAG)).toEqual([]);
    expect(policyProblems(PAGE_WITH_TAG)).toEqual([]);
  });

  it("refuses a page without the tag, and the message shows the required start", () => {
    expect(
      policyProblems("<!doctype html><html><head></head><body>x</body></html>"),
    ).toEqual([expect.stringContaining(MISSING)]);
    expect(
      policyProblems("<!doctype html><html><head></head><body>x</body></html>"),
    ).toEqual([expect.stringContaining(PAGE_START)]);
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
      const html = `<html><head><meta http-equiv="Content-Security-Policy" content="${content}"></head></html>`;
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

const CHARSET = `<meta charset="utf-8">`;
const VIEWPORT = `<meta name="viewport" content="width=device-width, initial-scale=1">`;
const TITLE = `<title>Kore · decision</title>`;

const REFUSED_PLACEMENTS: [string, string, string][] = [
  [
    "after a title in head",
    `<head>${TITLE}${PAGE_CSP_TAG}</head><body>x</body>`,
    "<title> comes where the page needs",
  ],
  [
    "after a script in head",
    `<head><script>x</script>${PAGE_CSP_TAG}</head><body>x</body>`,
    "<script> comes where the page needs",
  ],
  [
    "after a style in head",
    `<head><style>x</style>${PAGE_CSP_TAG}</head><body>x</body>`,
    "<style> comes where the page needs",
  ],
  [
    "after a link in head",
    `<head><link rel="x" href="#y">${PAGE_CSP_TAG}</head><body>x</body>`,
    `<link rel="x" href="#y"> comes where the page needs`,
  ],
  [
    "after text in head",
    `<head>hi${PAGE_CSP_TAG}</head><body>x</body>`,
    "text comes where the page needs",
  ],
  [
    "after text before head",
    `hello<head>${PAGE_CSP_TAG}</head><body>x</body>`,
    "text comes where the page needs <head>",
  ],
  [
    "in noscript in head",
    `<head><noscript>${PAGE_CSP_TAG}</noscript></head><body>x</body>`,
    "<noscript> comes where the page needs",
  ],
  [
    "in template in head",
    `<head><template>${PAGE_CSP_TAG}</template></head><body>x</body>`,
    "<template> comes where the page needs",
  ],
  [
    "in svg in head",
    `<head><svg>${PAGE_CSP_TAG}</svg></head><body>x</body>`,
    "<svg> comes where the page needs",
  ],
  [
    "in body, after head closes",
    `<head>${CHARSET}</head><body><main>x</main>${PAGE_CSP_TAG}</body>`,
    "</head> comes where the page needs",
  ],
  [
    "in body, after body content",
    `<body><main>x</main>${PAGE_CSP_TAG}</body>`,
    "the page has no <head> start tag",
  ],
  [
    "in svg in body",
    `<body><svg>${PAGE_CSP_TAG}</svg></body>`,
    "the page has no <head> start tag",
  ],
];

describe("a decision page's policy meta is in head, in the stated order", () => {
  it("accepts charset, viewport, the policy, then the title and a style", () => {
    const html = `<!doctype html><html><head>${CHARSET}${VIEWPORT}${PAGE_CSP_TAG}${TITLE}<style>main{color:#fff}</style></head><body><main>x</main></body></html>`;
    expect(networkLoads(html)).toEqual([]);
    expect(policyProblems(html)).toEqual([]);
  });

  it("accepts line breaks and indentation between the head elements", () => {
    const html = `<!doctype html>\n<html lang="en">\n<head>\n  ${CHARSET}\n  ${VIEWPORT}\n  ${PAGE_CSP_TAG}\n  ${TITLE}\n</head>\n<body>x</body>\n</html>`;
    expect(policyProblems(html)).toEqual([]);
  });

  it("accepts the viewport before the charset", () => {
    const html = `<!doctype html><html><head>${VIEWPORT}${CHARSET}${PAGE_CSP_TAG}${TITLE}</head><body>x</body></html>`;
    expect(policyProblems(html)).toEqual([]);
  });

  it.each(REFUSED_PLACEMENTS)(
    "refuses the policy meta %s",
    (_, body, reason) => {
      expect(policyProblems(`<!doctype html><html>${body}</html>`)).toEqual([
        expect.stringContaining(reason),
      ]);
    },
  );

  it("refuses a head inside body, since browsers ignore the policy there", () => {
    expect(
      policyProblems(
        `<!doctype html><html><body><head>${PAGE_CSP_TAG}</head></body></html>`,
      ),
    ).toEqual([
      expect.stringContaining("<body> comes where the page needs <head>"),
    ]);
  });

  it("refuses a page with no head element, and says the page has no head and shows the start", () => {
    const problems = policyProblems(
      `<!doctype html><html><body>${PAGE_CSP_TAG}</body></html>`,
    );
    expect(problems).toEqual([
      expect.stringContaining("the page has no <head> start tag"),
    ]);
    expect(problems).toEqual([expect.stringContaining(PAGE_START)]);
  });
});
