import { beforeEach, describe, expect, it, vi } from "vitest";
import { flagRefusals, refusalsOf } from "./judge-expand-proof-flags.js";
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
const LOCAL = ["local", "k3d-kore-local"];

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
    expect(await flagRefusals(apiReturning(""), REPO, 42, LOCAL)).toEqual({
      kind: "passed",
    });
    expect(flagsAdded).not.toHaveBeenCalled();
  });

  it("passes when every flag the catalog patch adds has a confirmed local verification on main", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({ kind: "passed" });
  });

  it("passes a catalog patch that only removes a flag, because flagsAdded names no flag to check", async () => {
    vi.mocked(flagsAdded).mockReturnValue([]);
    expect(
      await flagRefusals(
        apiReturning(catalogRow('-  "name": "old",\n')),
        REPO,
        42,
        LOCAL,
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
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({ kind: "unverified", names: ["new-flag"] });
  });

  it("names only the added flags without a verification, and passes the verified one", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["a-flag", "b-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["b-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42, LOCAL),
    ).toEqual({ kind: "unverified", names: ["a-flag"] });
  });

  it("reads the verified flags of main for the repository and the environment names", async () => {
    const api = apiReturning(catalogRow(PATCH));
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    await flagRefusals(api, REPO, 42, LOCAL);
    expect(verifiedFlagsOnMain).toHaveBeenCalledWith(api, REPO, LOCAL);
  });
});

describe("flagRefusals refuses a catalog patch it cannot read", () => {
  it("refuses with the unreadable-patch refusal when GitHub gives no patch for the catalog, and reads no outcome", async () => {
    expect(
      await flagRefusals(apiReturning(catalogRow(null)), REPO, 42, LOCAL),
    ).toEqual({ kind: "unreadable-patch", refusal: UNREADABLE_PATCH });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });

  it("refuses an empty patch the same way, because it names no flag to read", async () => {
    vi.mocked(flagsAdded).mockReturnValue(undefined);
    expect(
      await flagRefusals(apiReturning(catalogRow("")), REPO, 42, LOCAL),
    ).toEqual({
      kind: "unreadable-patch",
      refusal: UNREADABLE_PATCH,
    });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals reads GitHub's answer for the changed files", () => {
  it("asks GitHub for the changed files with a jq filter that reads each file in the array", async () => {
    const api = apiReturning("");
    await flagRefusals(api, REPO, 42, LOCAL);
    expect(api).toHaveBeenCalledWith([
      "api",
      "--paginate",
      "repos/corekraft/kore/pulls/42/files",
      "--jq",
      `.[] | select(.filename == "${CATALOG}") | [.filename, .patch] | @json`,
    ]);
  });

  it("reports unreadable files, and reads no outcome, when a changed-file row is not JSON", async () => {
    expect(
      await flagRefusals(apiReturning("not json\n"), REPO, 42, LOCAL),
    ).toEqual({ kind: "unreadable-files" });
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("refusalsOf words each refusal for the person who ran the command", () => {
  it("gives no refusal for a passed check", () => {
    expect(refusalsOf(42, { kind: "passed" })).toEqual([]);
  });

  it("names harness judge expand-proof with the PR in the unreadable-output refusal", () => {
    expect(refusalsOf(42, { kind: "unreadable-files" })).toEqual([
      "gh returned unreadable output for the changed files of expand PR #42. Check `gh auth status`, then rerun `harness judge expand-proof 42`.",
    ]);
  });

  it("gives the unreadable-patch refusal the check already carries", () => {
    expect(
      refusalsOf(42, { kind: "unreadable-patch", refusal: UNREADABLE_PATCH }),
    ).toEqual([UNREADABLE_PATCH]);
  });

  it("gives one unverified-flag refusal per flag, each naming the flag and harness judge expand-proof", () => {
    const names = ["a-flag", "b-flag"];
    expect(refusalsOf(42, { kind: "unverified", names })).toEqual([
      "flag a-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag a-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.",
      "flag b-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag b-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.",
    ]);
  });
});
