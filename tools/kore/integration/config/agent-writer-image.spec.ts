import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const IMAGE_FOLDER = "images/agent-writer";

const DIGEST = /@sha256:[0-9a-f]{64}$/;

function instructions(dockerfile: string): string[] {
  return dockerfile
    .replace(/\\\n/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function stageOpeners(dockerfile: string): string[] {
  return instructions(dockerfile).filter((line) => /^FROM\s/i.test(line));
}

function basesWithoutDigest(dockerfile: string): string[] {
  const stages = new Set<string>();
  const missing: string[] = [];
  for (const line of stageOpeners(dockerfile)) {
    const words = line.split(/\s+/).filter((word) => !word.startsWith("--"));
    const image = words[1] ?? "";
    const alias = words[3];
    if (!stages.has(image) && !DIGEST.test(image)) {
      missing.push(line);
    }
    if (alias !== undefined) {
      stages.add(alias);
    }
  }
  return missing;
}

function downloadsWithoutChecksum(dockerfile: string): string[] {
  return instructions(dockerfile).filter(
    (line) =>
      /^(RUN|ADD)\s/i.test(line) &&
      /\b(curl|wget)\b|^ADD\s+(--\S+\s+)*https?:/i.test(line) &&
      !/\bsha256sum\b.*(-c\b|--check\b)|--checksum=sha256:/.test(line),
  );
}

function lastUser(dockerfile: string): string | undefined {
  return instructions(dockerfile)
    .filter((line) => /^USER\s/i.test(line))
    .map((line) => line.split(/\s+/)[1] ?? "")
    .at(-1);
}

function copiesOutsideImageFolder(dockerfile: string): string[] {
  const outside = (source: string): boolean =>
    /^[/~]|^[a-z][a-z0-9+.-]*:|\$/i.test(source) ||
    source.split("/").includes("..");
  return instructions(dockerfile).filter((line) => {
    const words = line.split(/\s+/);
    if (
      !/^(COPY|ADD)$/i.test(words[0] ?? "") ||
      words.some((word) => word.startsWith("--from="))
    ) {
      return false;
    }
    const paths = words.slice(1).filter((word) => !word.startsWith("--"));
    return paths.slice(0, -1).some(outside);
  });
}

const glue = (...parts: string[]): string => parts.join("");

function tokenPatterns(): RegExp[] {
  const kinds = [
    ["gh", "[pousr]", "_[A-Za-z0-9]{20,}"],
    ["github", "_pat", "_[A-Za-z0-9_]{20,}"],
    ["AK", "IA", "[0-9A-Z]{16}"],
    ["-----BEGIN ", "[A-Z ]*", "PRIVATE KEY-----"],
    ["xox", "[abprs]", "-[A-Za-z0-9-]{10,}"],
    ["sk", "-[A-Za-z0-9_-]{20,}"],
    ["eyJ", "[A-Za-z0-9_-]{10,}", "\\.", "eyJ"],
    ["(?:to", "ken|pass", "word)", "\\s*[=:]\\s*['\"]?[\\w+/-]{16,}"],
  ];
  return kinds.map((parts) => new RegExp(glue(...parts), "i"));
}

function linesWithTokenLiteral(text: string): string[] {
  const patterns = tokenPatterns();
  return text
    .split("\n")
    .filter((line) => patterns.some((pattern) => pattern.test(line)));
}

function toolsOf(miseToml: string): Map<string, string> {
  const tools = new Map<string, string>();
  let inTools = false;
  for (const line of miseToml.split("\n")) {
    const header = /^\[(.+)\]\s*$/.exec(line);
    if (header) {
      inTools = header[1] === "tools";
      continue;
    }
    const entry = /^("?)([^"=\s]+)\1\s*=\s*"([^"]+)"\s*$/.exec(line);
    if (inTools && entry) {
      tools.set(entry[2] ?? "", entry[3] ?? "");
    }
  }
  return tools;
}

function toolsNotInstalled(
  dockerfile: string,
  tools: Map<string, string>,
): string[] {
  const installs = instructions(dockerfile).filter((line) =>
    /\bmise\s+(install|use)\b/.test(line),
  );
  const wholeTable = installs.some((line) =>
    /\bmise\s+install\s*(?:$|&&|;|\|\|)/.test(line),
  );
  if (wholeTable) {
    return [];
  }
  const text = installs.join("\n");
  return [...tools]
    .filter(([name, version]) => !text.includes(`${name}@${version}`))
    .map(([name, version]) => `${name}@${version}`);
}

describe("the checks of the agent-writer image on a Dockerfile that breaks each rule", () => {
  test("names a base that has a tag and no digest", () => {
    expect(basesWithoutDigest("FROM debian:trixie-slim\nUSER 1000")).toEqual([
      "FROM debian:trixie-slim",
    ]);
  });

  test("lets a later stage start from an earlier stage by its name", () => {
    const base = "FROM debian:trixie-slim@sha256:" + "a".repeat(64);
    expect(basesWithoutDigest(`${base} AS tools\nFROM tools`)).toEqual([]);
  });
});

describe("the checks of the downloads and the user of the agent-writer image", () => {
  test("names a download that no sha256 check follows", () => {
    expect(
      downloadsWithoutChecksum("RUN curl -fsSLo /tmp/x https://example.org/x"),
    ).toHaveLength(1);
    expect(
      downloadsWithoutChecksum("ADD https://example.org/x /tmp/x"),
    ).toHaveLength(1);
  });

  test("takes a sha256 check on the downloaded file as the check", () => {
    expect(
      downloadsWithoutChecksum(
        "ADD --checksum=sha256:" +
          "c".repeat(64) +
          " https://example.org/x /tmp/x",
      ),
    ).toEqual([]);
  });

  test("reports the last user, so a later root user is seen", () => {
    expect(lastUser("USER 1000:1000\nRUN true\nUSER root")).toBe("root");
    expect(lastUser("RUN true")).toBeUndefined();
  });
});

describe("the checks of the copies and the token literals of the agent-writer image", () => {
  test("names a COPY or ADD of a path outside the image folder", () => {
    for (const line of [
      "COPY ../../.mise.toml /etc/",
      "COPY /etc/passwd /tmp/",
      "COPY ~/secrets /tmp/",
      "ADD https://example.org/x /tmp/x",
      "COPY $SOURCE /tmp/",
    ]) {
      expect(copiesOutsideImageFolder(line), line).toHaveLength(1);
    }
    expect(copiesOutsideImageFolder("COPY --from=tools /x /x")).toEqual([]);
  });

  test("names a line that holds a token literal of each common kind", () => {
    for (const literal of [
      glue("gh", "p", "_", "a".repeat(30)),
      glue("github", "_pat", "_", "A".repeat(30)),
      glue("AK", "IA", "A".repeat(16)),
      glue("-----BEGIN ", "RSA ", "PRIVATE KEY-----"),
      glue("to", "ken=", "z".repeat(24)),
    ]) {
      expect(linesWithTokenLiteral(`ENV X ${literal}`), literal).toHaveLength(
        1,
      );
    }
  });
});

describe("the checks of the mise tools of the agent-writer image", () => {
  test("names each mise tool that no install line covers", () => {
    const tools = new Map([
      ["node", "26.14.0"],
      ["crane", "0.22.1"],
    ]);
    expect(toolsNotInstalled("RUN mise use -g node@26.14.0", tools)).toEqual([
      "crane@0.22.1",
    ]);
    expect(toolsNotInstalled("RUN mise install node", tools)).toEqual([
      "node@26.14.0",
      "crane@0.22.1",
    ]);
  });

  test("takes a bare mise install as an install of the whole tools table", () => {
    const tools = new Map([["node", "26.14.0"]]);
    expect(toolsNotInstalled("RUN mise install", tools)).toEqual([]);
    expect(toolsNotInstalled("RUN mise install && true", tools)).toEqual([]);
  });

  test("reads the tools table of a mise file and nothing outside it", () => {
    const tools = toolsOf(
      '[tools]\nnode = "1.0.0"\n"npm:squawk-cli" = "2.0.0"\n\n[tasks.x]\nrun = "y"\n',
    );
    expect([...tools]).toEqual([
      ["node", "1.0.0"],
      ["npm:squawk-cli", "2.0.0"],
    ]);
  });
});

describe("the Dockerfile of the agent-writer image", () => {
  async function dockerfile(): Promise<string> {
    return readFile(join(await findRoot(), IMAGE_FOLDER, "Dockerfile"), "utf8");
  }

  test("starts every stage from a base pinned by digest", async () => {
    const text = await dockerfile();
    assert.ok(stageOpeners(text).length > 0, "the Dockerfile has no FROM line");
    expect(basesWithoutDigest(text)).toEqual([]);
  });

  test("checks the sha256 of every download", async () => {
    expect(downloadsWithoutChecksum(await dockerfile())).toEqual([]);
  });

  test("ends as the user of uid 1000", async () => {
    expect(lastUser(await dockerfile())).toMatch(/^1000(:1000)?$/);
  });

  test("copies and adds nothing from outside the image folder", async () => {
    expect(copiesOutsideImageFolder(await dockerfile())).toEqual([]);
  });

  test("holds no token literal in the Dockerfile or its ignore file", async () => {
    const root = await findRoot();
    for (const name of ["Dockerfile", "Dockerfile.dockerignore"]) {
      const text = await readFile(join(root, IMAGE_FOLDER, name), "utf8");
      expect(linesWithTokenLiteral(text), name).toEqual([]);
    }
  });

  test("installs every tool of the tools table of .mise.toml", async () => {
    const root = await findRoot();
    const tools = toolsOf(await readFile(join(root, ".mise.toml"), "utf8"));
    assert.ok(tools.size > 0, ".mise.toml has no tools table");
    expect(toolsNotInstalled(await dockerfile(), tools)).toEqual([]);
  });
});

describe("the workflow of the agent-writer image", () => {
  const steps = async (): Promise<string[]> =>
    (
      await readFile(
        join(await findRoot(), ".github/workflows/agent-writer-image.yml"),
        "utf8",
      )
    )
      .split(/^ {6}- name: /m)
      .slice(1);
  const at = (all: string[], fragment: string): number =>
    all.findIndex((step) => step.includes(fragment));

  test("runs by hand only, on main, and signs the pushed digest keylessly with the pinned cosign", async () => {
    const text = (await steps()).join("\n");
    expect(text).toMatch(
      /refs\/heads\/main[\s\S]*Dispatch the workflow on main/,
    );
    expect(text).toMatch(/install_args: cosign\n/);
    expect(text).toMatch(/mise exec -- cosign sign --yes "\$IMAGE@\$DIGEST"/);
    expect(text).not.toMatch(/cosign sign[^\n]*(--key|\$KORE_COMMIT)/);
  });

  test("builds into the daemon, scans, then pushes, then signs", async () => {
    const all = await steps();
    const order = ["--load", "--scanners secret", "docker push", "cosign sign"];
    const found = order.map((fragment) => at(all, fragment));
    expect(found.every((index) => index > 0)).toBe(true);
    expect(found).toEqual([...found].sort((a, b) => a - b));
    expect(at(all, "--push")).toBe(-1);
  });

  test("pins the scanner by version and digest", async () => {
    const all = await steps();
    const scan = all[at(all, "SCANNER:")] ?? "";
    expect(scan).toMatch(
      /SCANNER: ghcr\.io\/aquasecurity\/trivy:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}\n/,
    );
  });

  test("fails on a hit and prints only the path and the rule name of it", async () => {
    const all = await steps();
    const scan = all[at(all, "--scanners secret")] ?? "";
    expect(scan).toMatch(/exit 1/);
    expect(scan).toMatch(/\.Target.*\.RuleID/);
    expect(scan).not.toMatch(
      /\.Match|\.Code|--format table|cat "\$scan\/secrets/,
    );
    for (const kind of [
      "kube/",
      "id_(rsa",
      "pem",
      "git-credentials",
      "npmrc",
      "hosts",
    ]) {
      expect(scan, kind).toContain(kind);
    }
  });
});
