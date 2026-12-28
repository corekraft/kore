import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

const repo = new URL("../../../../", import.meta.url);
const chart = new URL("infra/charts/image-digest-check/", repo);

function read(url: URL): string {
  return readFileSync(url, "utf8");
}

function readChart(path: string): string {
  return read(new URL(path, chart));
}

function readRepo(path: string): string {
  return read(new URL(path, repo));
}

type Check = {
  name: string;
  namespace: string;
  selector: string;
  container: string;
  digest: string;
  source: string;
  entry: string;
};

function listedChecks(): Check[] {
  return parse(readChart("values.yaml")).checks;
}

describe("the image digest check: what it compares", () => {
  it("lists at least one image, so an empty list is never the whole check", () => {
    expect(listedChecks().length).toBeGreaterThan(0);
  });

  it("lists only a namespace that a component without a flag creates on kore-local", () => {
    const components = parse(readRepo("infra/catalog/components.yaml"))
      .components as {
      namespace?: string;
      featureFlag?: string;
    }[];
    for (const check of listedChecks()) {
      const unflagged = components.some(
        (component) =>
          component.namespace === check.namespace &&
          component.featureFlag === undefined,
      );
      expect(
        unflagged,
        `${check.name} lists namespace ${check.namespace}, which no unflagged component creates on kore-local`,
      ).toBe(true);
    }
  });

  it("compares each listed digest with the digest its source file names in git", () => {
    for (const check of listedChecks()) {
      const source = parse(readRepo(check.source));
      const entry = source.images.find(
        (candidate: { name: string }) => candidate.name === check.entry,
      );
      expect(
        entry,
        `no entry named ${check.entry} in ${check.source}`,
      ).toBeDefined();
      expect(
        entry.image.split("@")[1],
        `${check.name} digest in ${check.source}`,
      ).toBe(check.digest);
    }
  });

  it("pins each digest as sha256 with 64 hex characters", () => {
    for (const check of listedChecks()) {
      expect(check.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  it("runs the kubectl image pinned by digest, the same digest that the sweeper runs", () => {
    const sweeper = parse(
      readRepo("infra/charts/signin-test-user/values.yaml"),
    );
    const kubectlImage = parse(readChart("values.yaml")).kubectlImage;
    expect(kubectlImage).toMatch(
      /^cgr\.dev\/chainguard\/kubectl@sha256:[0-9a-f]{64}$/,
    );
    expect(kubectlImage).toBe(sweeper.kubectlImage);
  });
});

describe("the image digest check: the flag that ships it off", () => {
  it("is gated by the flag image-digest-check on the component", () => {
    const components = parse(
      readRepo("infra/catalog/components.yaml"),
    ).components;
    const component = components.find(
      (candidate: { name: string }) =>
        candidate.name === "kore-image-digest-check",
    );
    expect(component).toBeDefined();
    expect(component.featureFlag).toBe("image-digest-check");
    expect(component.namespace).toBe("kore-image-check");
  });

  it("is not applicable to kore-prod or kore-nonprod, so it can never turn on there", () => {
    const flags = parse(readRepo("infra/catalog/flags.yaml")).flags;
    const flag = flags.find(
      (candidate: { name: string }) => candidate.name === "image-digest-check",
    );
    expect(flag).toBeDefined();
    expect(flag.applies).toContain("local");
    expect(flag.notApplicable).toEqual(
      expect.arrayContaining(["nonprod", "prod"]),
    );
  });

  it("ships off in kore-local", () => {
    const environment = parse(
      readRepo("infra/environments/local/environment.yaml"),
    );
    expect(environment.features["image-digest-check"]).toBe(false);
  });
});
