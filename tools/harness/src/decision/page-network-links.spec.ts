import { describe, expect, it } from "vitest";
import { networkLoads } from "./page-network.js";

describe("a decision page links only in three forms", () => {
  it("allows a link to an in-page anchor", () => {
    expect(networkLoads('<a href="#intent">Intent</a>')).toEqual([]);
  });

  it("allows a link to an issue on the corekraft/kore repository", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280">issue</a>',
      ),
    ).toEqual([]);
  });

  it("allows a link to a pull request on the corekraft/kore repository", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/pull/3491">pull request</a>',
      ),
    ).toEqual([]);
  });

  it("allows a link to a markdown file under docs on the main branch", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/decisions/0223-every-owner-decision-comes-as-a-self-contained-page.md">ADR 0223</a>',
      ),
    ).toEqual([]);
  });

  it("allows the same three forms in an xlink:href", () => {
    expect(
      networkLoads(
        '<a xlink:href="#intent">a</a><a xlink:href="https://github.com/corekraft/kore/issues/3280">b</a><a xlink:href="https://github.com/corekraft/kore/blob/main/docs/x.md">c</a>',
      ),
    ).toEqual([]);
  });

  it("refuses a link to another website, a relative page or a mail address", () => {
    expect(networkLoads('<a href="https://example.com/">x</a>')).toHaveLength(
      1,
    );
    expect(networkLoads('<a href="page.html">x</a>')).toHaveLength(1);
    expect(networkLoads('<a href="mailto:a@example.com">x</a>')).toHaveLength(
      1,
    );
  });

  it("refuses an issue link with anything after its number", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280/x">x</a>',
      ),
    ).toHaveLength(1);
  });
});

describe("a decision page refuses a repository link that is not a markdown file under docs", () => {
  it("refuses a repository link that lists a directory under tree/ instead of a file", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/tree/main/docs/decisions">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses a repository file that is not markdown", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/x.txt">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses a '..' in a repository doc path, which could leave docs", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/../.github/x.md">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses a percent escape in a repository doc path", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/a%2e%2e/x.md">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses an ampersand or a backslash in a link, since either can hide an address", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/a&amp;b.md">x</a>',
      ),
    ).toHaveLength(1);
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/a\\b.md">x</a>',
      ),
    ).toHaveLength(1);
  });
});

describe("a decision page refuses a query or a fragment on an issue or a repository doc", () => {
  it("refuses a query on an issue link or on a repository doc", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280?tab=comments">x</a>',
      ),
    ).toHaveLength(1);
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/x.md?plain=1">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses a fragment on a repository doc, such as a line anchor", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/x.md#L10">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses a fragment on an issue link, since only the bare issue is allowed", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280#issuecomment-1">x</a>',
      ),
    ).toHaveLength(1);
  });
});

describe("a decision page refuses a look-alike host, userinfo or plain http", () => {
  it("refuses a look-alike host that only starts with github.com", () => {
    expect(
      networkLoads(
        '<a href="https://github.com.evil/corekraft/kore/issues/3280">x</a>',
      ),
    ).toHaveLength(1);
    expect(
      networkLoads(
        '<a href="https://github.com.evil/corekraft/kore/blob/main/docs/x.md">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses userinfo in front of github.com, which moves the host", () => {
    expect(
      networkLoads(
        '<a href="https://corekraft@github.com/corekraft/kore/issues/3280">x</a>',
      ),
    ).toHaveLength(1);
    expect(
      networkLoads(
        '<a href="https://user:pass@github.com/corekraft/kore/blob/main/docs/x.md">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses plain http, since only https links are allowed", () => {
    expect(
      networkLoads(
        '<a href="http://github.com/corekraft/kore/issues/3280">x</a>',
      ),
    ).toHaveLength(1);
    expect(
      networkLoads(
        '<a href="http://github.com/corekraft/kore/blob/main/docs/x.md">x</a>',
      ),
    ).toHaveLength(1);
  });
});

describe("a decision page loads a repository doc only as a link, never as a resource", () => {
  it("refuses a repository doc on an element that is not a link, since it would load", () => {
    expect(
      networkLoads(
        '<svg><use href="https://github.com/corekraft/kore/blob/main/docs/x.md"></use></svg>',
      ),
    ).toHaveLength(1);
  });

  it("refuses an issue or a repository doc in src or srcset, which only inline images may load", () => {
    expect(
      networkLoads('<img src="https://github.com/corekraft/kore/issues/3280">'),
    ).toHaveLength(1);
    expect(
      networkLoads(
        '<img srcset="https://github.com/corekraft/kore/blob/main/docs/x.md 1x">',
      ),
    ).toHaveLength(1);
  });
});
