import { beforeEach, describe, expect, it, vi } from "vitest";
import { flagRefusals } from "./judge-expand-proof-flags.js";
import {
  flagsAdded,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

vi.mock("./judge-expand-proof-outcomes.js", () => ({
  flagsAdded: vi.fn(),
  verifiedFlagsOnMain: vi.fn(),
}));

const REPO = "corekraft/kore";
const CATALOG = "infra/catalog/flags.yaml";
const PATCH = '+      "name": "new-flag",\n';

function apiReturning(output: string) {
  return vi.fn(async (_args: readonly string[]) => output);
}

function catalogRow(patch: string | null): string {
  return `${JSON.stringify([CATALOG, patch])}\n`;
}

const UNREADABLE_PATCH = `GitHub gave no readable patch for ${CATALOG}, so the flags it adds cannot be read. GitHub omits the patch of a large diff, and a rerun gets the same omission, so this command cannot prove expand PR 42. Send its contract back as missing proof with \`harness judge send-back <contract-pr> --reason "<why>" --category missing-proof\`, and name expand PR 42 to the lead.`;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("flagRefusals passes an expand PR that adds no flag", () => {
  it("passes, and reads no flag name, when the expand PR does not change the flag catalog", async () => {
    expect(await flagRefusals(apiReturning(""), REPO, 42)).toEqual({
      kind: "passed",
    });
    expect(flagsAdded).not.toHaveBeenCalled();
  });

  it("passes when every flag the catalog patch adds has a confirmed local verification on main", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42),
    ).toEqual({ kind: "passed" });
  });

  it("passes a catalog patch that only removes a flag, because flagsAdded names no flag to check", async () => {
    vi.mocked(flagsAdded).mockReturnValue([]);
    expect(
      await flagRefusals(
        apiReturning(catalogRow('-  "name": "old",\n')),
        REPO,
        42,
      ),
    ).toEqual({ kind: "passed" });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals names each added flag with no confirmed local verification", () => {
  it("names an added flag that has no confirmed local verification on main", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set());
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42),
    ).toEqual({ kind: "unverified", names: ["new-flag"] });
  });

  it("names only the added flags without a verification, and passes the verified one", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["a-flag", "b-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["b-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42),
    ).toEqual({ kind: "unverified", names: ["a-flag"] });
  });

  it("reads the verified flags of main for the repository", async () => {
    const api = apiReturning(catalogRow(PATCH));
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    await flagRefusals(api, REPO, 42);
    expect(verifiedFlagsOnMain).toHaveBeenCalledWith(api, REPO);
  });
});

describe("flagRefusals refuses a catalog patch it cannot read", () => {
  it("refuses with the unreadable-patch refusal when GitHub gives no patch for the catalog, and reads no outcome", async () => {
    expect(
      await flagRefusals(apiReturning(catalogRow(null)), REPO, 42),
    ).toEqual({ kind: "unreadable-patch", refusal: UNREADABLE_PATCH });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });

  it("refuses an empty patch the same way, because it names no flag to read", async () => {
    vi.mocked(flagsAdded).mockReturnValue(undefined);
    expect(await flagRefusals(apiReturning(catalogRow("")), REPO, 42)).toEqual({
      kind: "unreadable-patch",
      refusal: UNREADABLE_PATCH,
    });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals reads GitHub's answer for the changed files", () => {
  it("asks GitHub for the changed files with a jq filter that reads each file in the array", async () => {
    const api = apiReturning("");
    await flagRefusals(api, REPO, 42);
    expect(api).toHaveBeenCalledWith([
      "api",
      "--paginate",
      "repos/corekraft/kore/pulls/42/files",
      "--jq",
      `.[] | select(.filename == "${CATALOG}") | [.filename, .patch] | @json`,
    ]);
  });

  it("reports unreadable files, and reads no outcome, when a changed-file row is not JSON", async () => {
    expect(await flagRefusals(apiReturning("not json\n"), REPO, 42)).toEqual({
      kind: "unreadable-files",
    });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});
