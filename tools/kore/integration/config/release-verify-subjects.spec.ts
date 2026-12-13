import { expect, test } from "vitest";
import {
  loadRepository,
  releaseVerifySubjects,
  trustedAppSubjects,
} from "../../src/config/index.js";

const appSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@5bc4b7124cb2be0ab3e4c500dca089fe8756cd51";

test("the real local overlay trusts a key, so verify-release refuses it by name and gives no subject to verify against", async () => {
  const repository = await loadRepository("local");

  expect(() => releaseVerifySubjects(repository)).toThrow(
    "images verify-release needs keyless trust.subjects, and the environment local trusts a key (local-kore-key)",
  );
});

for (const environment of ["nonprod", "prod"]) {
  test(`verify-release of ${environment} checks the release subjects and the app subject of its overlay once, while app-image-trust is off`, async () => {
    const repository = await loadRepository(environment);
    const trust = repository.imageTrustValues?.["trust"] as Record<
      string,
      unknown
    >;

    expect(trustedAppSubjects(repository)).toEqual([]);
    expect(releaseVerifySubjects(repository)).toEqual([
      ...(trust["subjects"] as string[]),
      appSubject,
    ]);
  });
}
