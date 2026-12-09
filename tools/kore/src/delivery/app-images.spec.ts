import { describe, expect, test } from "vitest";
import { planAppImages, type AppImagesInput } from "./app-images.js";

const GOOD_IMAGES = JSON.stringify([
  {
    name: "web",
    context: "web",
    dockerfile: "web/Dockerfile",
    carriesPlan: false,
  },
  {
    name: "api",
    context: ".",
    dockerfile: "api/Dockerfile",
    carriesPlan: true,
  },
]);

function insideApp(path: string): string {
  return path === "." ? "/srv/app" : `/srv/app/${path}`;
}

function input(over: Partial<AppImagesInput> = {}): AppImagesInput {
  const paths: Record<string, "file" | "directory"> = {
    web: "directory",
    ".": "directory",
    "web/Dockerfile": "file",
    "api/Dockerfile": "file",
    bff: "directory",
    "bff/gradlew": "file",
    "bff/build.gradle.kts": "file",
  };
  return {
    versionText: "1.2.3\n",
    imagesText: GOOD_IMAGES,
    migrations: true,
    kindOf: (path) => Promise.resolve(paths[path]),
    realPathOf: (path) =>
      Promise.resolve(paths[path] === undefined ? undefined : insideApp(path)),
    ...over,
  };
}

function linkedTo(path: string, target: string): Partial<AppImagesInput> {
  return {
    realPathOf: (found) =>
      Promise.resolve(found === path ? target : insideApp(found)),
  };
}

const refused = (over: Partial<AppImagesInput>) => planAppImages(input(over));

describe("planAppImages accepts a well-formed app", () => {
  test("returns the version and each image in its declared order", async () => {
    await expect(planAppImages(input())).resolves.toEqual({
      version: "1.2.3",
      migrations: true,
      images: [
        {
          name: "web",
          context: "web",
          dockerfile: "web/Dockerfile",
          carriesPlan: false,
        },
        {
          name: "api",
          context: ".",
          dockerfile: "api/Dockerfile",
          carriesPlan: true,
        },
      ],
    });
  });

  test("accepts no carrier when the app has no migrations/", async () => {
    const images = JSON.stringify([
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: false,
      },
    ]);
    await expect(
      planAppImages(input({ imagesText: images, migrations: false })),
    ).resolves.toMatchObject({ migrations: false });
  });

  test("accepts one carrier when the app has no migrations/", async () => {
    const images = JSON.stringify([
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: true,
      },
    ]);
    await expect(
      planAppImages(input({ imagesText: images, migrations: false })),
    ).resolves.toMatchObject({ migrations: false });
  });
});

describe("planAppImages refuses a VERSION it cannot use, naming the fix", () => {
  test("refuses a missing VERSION file and says what to add", async () => {
    await expect(refused({ versionText: undefined })).rejects.toThrow(
      "VERSION is missing at the app root; add a one-line file with the app's semver, such as 1.2.3",
    );
  });

  test.each(["v1.2", "1.2.3+abc1234", "1.2.3-rc.1", "latest"])(
    "refuses the version %s, quoting it",
    async (version) => {
      await expect(refused({ versionText: version })).rejects.toThrow(
        `VERSION must hold one semver such as 1.2.3; got "${version}"`,
      );
    },
  );
});

describe("planAppImages refuses an images.json it cannot use", () => {
  test("refuses a missing images.json and names the fields each image needs", async () => {
    await expect(refused({ imagesText: undefined })).rejects.toThrow(
      "images.json is missing at the app root; list each image as {name, context, dockerfile, carriesPlan}",
    );
  });

  test("refuses text that is not JSON", async () => {
    await expect(refused({ imagesText: "[{" })).rejects.toThrow(
      "images.json is not valid JSON",
    );
  });

  test.each([
    ["an empty list", "[]"],
    ["an object", "{}"],
    ["a scalar", "3"],
  ])(
    "refuses %s: it must be a non-empty list of images",
    async (_form, text) => {
      await expect(refused({ imagesText: text })).rejects.toThrow(
        "images.json must be a non-empty list of images",
      );
    },
  );

  test("refuses an image missing a field, naming its index and the field", async () => {
    const images = JSON.stringify([
      { name: "api", context: ".", dockerfile: "api/Dockerfile" },
    ]);
    await expect(refused({ imagesText: images })).rejects.toThrow(
      "images.json[0] needs carriesPlan: true or false",
    );
  });

  test("refuses two images with one name, since each is pushed under its name", async () => {
    const images = JSON.stringify([
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: true,
      },
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: false,
      },
    ]);
    await expect(refused({ imagesText: images })).rejects.toThrow(
      'images.json[1] repeats the name "api"; each image needs its own name',
    );
  });

  test.each(["Kore/App", "a b", "-api", "api_"])(
    "refuses the name %s, which is not a lower-case image name",
    async (name) => {
      const images = JSON.stringify([
        { name, context: ".", dockerfile: "api/Dockerfile", carriesPlan: true },
      ]);
      await expect(refused({ imagesText: images })).rejects.toThrow(
        `images.json[0] name "${name}" must be lower-case letters and digits, with . _ or - between them`,
      );
    },
  );
});

describe("planAppImages refuses an image path it cannot use in the app", () => {
  test.each(["/abs", "../escape", "web/../../x", ""])(
    "refuses the path %j, which must stay inside the app",
    async (path) => {
      const images = JSON.stringify([
        {
          name: "api",
          context: path,
          dockerfile: "api/Dockerfile",
          carriesPlan: true,
        },
      ]);
      await expect(refused({ imagesText: images })).rejects.toThrow(
        "images.json[0] context must be a relative path inside the app",
      );
    },
  );

  test("refuses a context that is not a directory and a dockerfile that is not a file", async () => {
    const images = JSON.stringify([
      {
        name: "api",
        context: "missing",
        dockerfile: "missing/Dockerfile",
        carriesPlan: true,
      },
    ]);
    await expect(refused({ imagesText: images })).rejects.toThrow(
      [
        "images.json[0] context missing is not a directory in the app",
        "images.json[0] dockerfile missing/Dockerfile is not a file in the app",
      ].join("\n"),
    );
  });
});

describe("planAppImages refuses a path whose real place is outside the app", () => {
  test("refuses a context that links out, naming the image, the path and the fix", async () => {
    await expect(refused(linkedTo("web", "/srv/elsewhere"))).rejects.toThrow(
      'images.json[0] image "web" context web leaves the app through a link to /srv/elsewhere; replace the link with a folder inside the app',
    );
  });

  test("refuses a dockerfile that links out, naming the image, the path and the fix", async () => {
    await expect(
      refused(linkedTo("api/Dockerfile", "/srv/Dockerfile")),
    ).rejects.toThrow(
      'images.json[1] image "api" dockerfile api/Dockerfile leaves the app through a link to /srv/Dockerfile; replace the link with a file inside the app',
    );
  });

  test("refuses a link to /srv/app-old, a sibling whose name only starts with the app's", async () => {
    await expect(refused(linkedTo("web", "/srv/app-old"))).rejects.toThrow(
      "leaves the app through a link to /srv/app-old",
    );
  });

  test("accepts a context whose link stays inside the app", async () => {
    await expect(
      planAppImages(input(linkedTo("web", "/srv/app/api"))),
    ).resolves.toMatchObject({ version: "1.2.3" });
  });
});

describe("planAppImages fails closed on the migration carrier", () => {
  test("refuses no carrier when migrations/ exists, since a plan needs one image to carry it", async () => {
    const images = JSON.stringify([
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: false,
      },
    ]);
    await expect(
      refused({ imagesText: images, migrations: true }),
    ).rejects.toThrow(
      "migrations/ exists, so exactly one image must carry the plan (carriesPlan: true); found 0",
    );
  });

  test("refuses two carriers, which would attest two migration plans", async () => {
    const images = JSON.stringify([
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: true,
      },
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: true,
      },
    ]);
    await expect(refused({ imagesText: images })).rejects.toThrow(
      "exactly one image must carry the plan (carriesPlan: true); found 2",
    );
  });

  test("refuses two carriers even when the app has no migrations/", async () => {
    const images = JSON.stringify([
      {
        name: "web",
        context: "web",
        dockerfile: "web/Dockerfile",
        carriesPlan: true,
      },
      {
        name: "api",
        context: ".",
        dockerfile: "api/Dockerfile",
        carriesPlan: true,
      },
    ]);
    await expect(
      refused({ imagesText: images, migrations: false }),
    ).rejects.toThrow("at most one image may carry the plan; found 2");
  });
});

describe("planAppImages accepts a Jib image with no dockerfile", () => {
  test("plans a jib entry with no problem and keeps builder in its output", async () => {
    const images = JSON.stringify([
      { name: "bff", context: "bff", builder: "jib", carriesPlan: true },
    ]);
    await expect(planAppImages(input({ imagesText: images }))).resolves.toEqual(
      {
        version: "1.2.3",
        migrations: true,
        images: [
          { name: "bff", context: "bff", builder: "jib", carriesPlan: true },
        ],
      },
    );
  });
});
