import { beforeEach, expect, test, vi } from "vitest";
import { findings } from "./findings.js";
import { FIX_LINK } from "./kb-support.js";
import { finding, proseLines, resolve } from "./markdown.js";

vi.mock("../flow/index.js", () => ({ flowMetricNames: vi.fn(() => []) }));
vi.mock("./command-checks.js", () => ({ commandFindings: vi.fn(() => []) }));
vi.mock("./domain-checks.js", () => ({ domainFindings: vi.fn(() => []) }));
vi.mock("./document-checks.js", () => ({ checkFrontmatter: vi.fn(() => []) }));
vi.mock("./idea-checks.js", () => ({
  checkIdea: vi.fn(() => []),
  ideaNumbers: vi.fn(() => ({ ideas: new Map(), problems: [] })),
}));
vi.mock("./markdown.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markdown.js")>()),
  anchors: vi.fn(() => []),
  finding: vi.fn(),
  isExternal: vi.fn(() => false),
  proseLines: vi.fn(),
  resolve: vi.fn(),
}));

const LINKED = "the [docs](../docs/README.md) folder";
const MISSING = "infra/catalog/semconv/docs/README.md";

function scan(docs: Record<string, string>) {
  return findings({
    files: () => Object.keys(docs),
    read: (path) => docs[path] ?? null,
  });
}

beforeEach(() => {
  vi.mocked(proseLines).mockImplementation((text) =>
    text === LINKED ? [{ line: 1, text }] : [],
  );
  vi.mocked(resolve).mockReturnValue(MISSING);
  vi.mocked(finding).mockReturnValue({
    file: "",
    line: 0,
    message: "",
    fix: "",
  });
});

test("a broken link in the vendored semantic-conventions README is not reported, since its links name folders the vendored copy leaves out", () => {
  scan({
    "docs/index.md": "",
    "infra/catalog/semconv/model/README.md": LINKED,
  });
  expect(finding).not.toHaveBeenCalled();
});

test("the same broken link in another file beside the vendored registry is still reported", () => {
  scan({
    "docs/index.md": "",
    "infra/catalog/semconv/model/notes.md": LINKED,
  });
  expect(finding).toHaveBeenCalledWith(
    "infra/catalog/semconv/model/notes.md",
    1,
    `link target ${MISSING} does not exist`,
    FIX_LINK,
  );
});
