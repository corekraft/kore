import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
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

function unverified(name: string): string {
  return `flag ${name}, added to ${CATALOG} by the expand PR, has no confirmed local verification outcome on main. Record one with \`harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag ${name} --environment local --evidence <run> --summary <text> --path <flagged path>\`, merge it to main, then rerun the judge's expand proof check on this expand PR.`;
}

const UNREADABLE_PATCH = `GitHub gave no readable patch for ${CATALOG}, so the flags it adds cannot be read. GitHub omits the patch of a large diff, and a rerun gets the same omission, so this command cannot prove expand PR 42. Send its contract back as missing proof with \`harness judge send-back <contract-pr> --reason "<why>" --category missing-proof\`, and name expand PR 42 to the lead.`;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("flagRefusals passes an expand PR that adds no flag", () => {
  it("passes, and reads no flag name, when the expand PR does not change the flag catalog", async () => {
    expect(await flagRefusals(apiReturning(""), REPO, 42)).toEqual([]);
    expect(flagsAdded).not.toHaveBeenCalled();
  });

  it("passes when every flag the catalog patch adds has a confirmed local verification on main", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["new-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42),
    ).toEqual([]);
  });

  it("passes a catalog patch that only removes a flag, because flagsAdded names no flag to check", async () => {
    vi.mocked(flagsAdded).mockReturnValue([]);
    expect(
      await flagRefusals(
        apiReturning(catalogRow('-  "name": "old",\n')),
        REPO,
        42,
      ),
    ).toEqual([]);
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });
});

describe("flagRefusals refuses each added flag with no confirmed local verification", () => {
  it("refuses an added flag that has no confirmed local verification on main, and names it", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["new-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set());
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42),
    ).toEqual([unverified("new-flag")]);
  });

  it("refuses only the added flags without a verification, and passes the verified one", async () => {
    vi.mocked(flagsAdded).mockReturnValue(["a-flag", "b-flag"]);
    vi.mocked(verifiedFlagsOnMain).mockResolvedValue(new Set(["b-flag"]));
    expect(
      await flagRefusals(apiReturning(catalogRow(PATCH)), REPO, 42),
    ).toEqual([unverified("a-flag")]);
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
  it("refuses when GitHub gives no patch for the catalog, and reads no outcome", async () => {
    expect(
      await flagRefusals(apiReturning(catalogRow(null)), REPO, 42),
    ).toEqual([UNREADABLE_PATCH]);
    expect(verifiedFlagsOnMain).not.toHaveBeenCalled();
  });

  it("refuses an empty patch the same way, because it names no flag to read", async () => {
    vi.mocked(flagsAdded).mockReturnValue(undefined);
    expect(await flagRefusals(apiReturning(catalogRow("")), REPO, 42)).toEqual([
      UNREADABLE_PATCH,
    ]);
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

  it("throws a JudgeError naming the next step when a changed-file row is not JSON", async () => {
    const error = await flagRefusals(apiReturning("not json\n"), REPO, 42).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as JudgeError).message).toBe(
      "gh returned unreadable output for the changed files of the expand PR. Check `gh auth status`, then rerun the judge's expand proof check on this expand PR.",
    );
  });
});
