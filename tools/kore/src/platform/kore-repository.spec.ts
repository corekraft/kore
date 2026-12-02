import { expect, test } from "vitest";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { koreRepositoryURL } from "./kore-repository.js";

const repository = fakeRepository();

function origin(remote: string) {
  return fakeRunner(() => `${remote}\n`);
}

test("the Kore repository URL is the git origin, as it is given when https", async () => {
  expect(
    await koreRepositoryURL(
      repository,
      origin("https://github.com/corekraft/kore.git").runner,
      "the suborg AppProjects need",
    ),
  ).toBe("https://github.com/corekraft/kore.git");
});

test("an origin that is not https refuses the Kore repository URL, naming what needs it and the fix", async () => {
  await expect(
    koreRepositoryURL(
      repository,
      origin("git@github.com:corekraft/kore.git").runner,
      "the suborg AppProjects need",
    ),
  ).rejects.toThrow(
    "the git origin git@github.com:corekraft/kore.git is not an https URL, which the suborg AppProjects need; set origin to the https URL of the repository",
  );
});
