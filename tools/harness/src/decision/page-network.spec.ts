import { describe, expect, it } from "vitest";
import { networkLoads } from "./page-network.js";

describe("a decision page loads nothing from the network", () => {
  it("refuses an image whose src is an https address", () => {
    expect(networkLoads('<img src="https://example.com/a.png">')).toHaveLength(
      1,
    );
  });

  it("refuses a protocol-relative src", () => {
    expect(networkLoads('<img src="//example.com/a.png">')).toHaveLength(1);
  });

  it("refuses any script that names a src", () => {
    expect(networkLoads('<script src="app.js"></script>')).toHaveLength(1);
  });

  it("refuses a stylesheet link", () => {
    expect(
      networkLoads('<link rel="stylesheet" href="styles.css">'),
    ).toHaveLength(1);
  });

  it("refuses an @import in a style block", () => {
    expect(networkLoads("<style>@import url(theme.css);</style>")).toHaveLength(
      1,
    );
  });

  it("refuses an href to a web address outside an anchor, such as an svg use", () => {
    expect(
      networkLoads('<svg><use href="https://example.com/s.svg#a"></use></svg>'),
    ).toHaveLength(1);
  });

  it("refuses a css url() that points at the network", () => {
    expect(
      networkLoads(
        '<div style="background:url(https://example.com/x.png)"></div>',
      ),
    ).toHaveLength(1);
  });

  it("names the element and the address it loads, so the author can fix it", () => {
    const [problem] = networkLoads('<img src="https://example.com/a.png">');
    expect(problem).toContain("<img");
    expect(problem).toContain("https://example.com/a.png");
  });

  it("allows a web link inside an anchor, since a reader follows it rather than loading it", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280">issue</a>',
      ),
    ).toEqual([]);
  });

  it("allows inline svg, fragment references and data uris", () => {
    expect(
      networkLoads(
        '<svg><defs><marker id="a"></marker></defs><path marker-end="url(#a)"/></svg><img src="data:image/png;base64,AB//CD==">',
      ),
    ).toEqual([]);
  });
});
