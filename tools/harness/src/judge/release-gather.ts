import { fileAt } from "./hostname-claims-tree.js";
import type { Api } from "./manifest-source.js";
import {
  manifestVersion,
  type ReleaseCommit,
  type ReleaseFacts,
  type ReleaseFiles,
} from "./release-proof.js";

const MANIFEST_FILE = ".release-please-manifest.json";
const RELEASE_REF = "refs/heads/release-please--branches--main";

interface ReadPull {
  readonly title: string;
  readonly body: string | null;
  readonly state: string;
  readonly merged: boolean;
  readonly mergeCommit: string;
  readonly base: string;
  readonly headRef: string;
  readonly headRepo: string | null;
  readonly headSha: string;
  readonly author: { readonly login: string; readonly type: string };
}

export interface ReleaseRun {
  readonly status: string;
  readonly url: string;
}

type History = Pick<ReleaseFacts, "releaseBase" | "tag" | "range">;

async function line(api: Api, path: string, jq: string): Promise<string> {
  return (await api(["api", path, "--jq", jq])).trim();
}

async function json<T>(api: Api, path: string, jq: string): Promise<T> {
  return JSON.parse(await api(["api", path, "--jq", jq])) as T;
}

class Reader {
  constructor(
    private readonly api: Api,
    private readonly repo: string,
  ) {}

  private file(path: string, ref: string): Promise<string | undefined> {
    return fileAt(this.api, this.repo, path, ref);
  }

  private async files(ref: string): Promise<ReleaseFiles> {
    return {
      manifest: await this.file(MANIFEST_FILE, ref),
      changelog: await this.file("CHANGELOG.md", ref),
    };
  }

  private async head(sha: string): Promise<ReleaseFacts["head"]> {
    const commit = await json<ReleaseFacts["head"]>(
      this.api,
      `repos/${this.repo}/commits/${sha}`,
      "{sha,parents:[.parents[].sha],author:.author.login,committer:.committer.login,message:.commit.message,verified:.commit.verification.verified,committedAt:.commit.committer.date,files:[.files[]|{path:.filename,status}]}",
    );
    const tree = await json<{ path: string; mode: string }[]>(
      this.api,
      `repos/${this.repo}/git/trees/${sha}`,
      "[.tree[]|{path,mode}]",
    );
    return {
      ...commit,
      files: commit.files.map((file) => ({
        ...file,
        mode: tree.find(({ path }) => path === file.path)?.mode,
      })),
    };
  }

  private mainAt({ merged, mergeCommit }: ReadPull): Promise<string> {
    return merged
      ? line(
          this.api,
          `repos/${this.repo}/commits/${mergeCommit}`,
          ".parents[0].sha",
        )
      : line(this.api, `repos/${this.repo}/git/ref/heads/main`, ".object.sha");
  }

  private async headMoves(head: string): Promise<(string | null)[]> {
    const log = await this.api([
      "api",
      "--paginate",
      `repos/${this.repo}/activity?ref=${RELEASE_REF}&direction=desc&per_page=100`,
      "--jq",
      ".[]|{after,actor:.actor.login}",
    ]);
    return log
      .split("\n")
      .filter((entry) => entry !== "")
      .map(
        (entry) => JSON.parse(entry) as { after: string; actor: string | null },
      )
      .filter(({ after }) => after === head)
      .map(({ actor }) => actor);
  }

  private async releaseBase(
    main: string,
    version: string,
  ): Promise<string | undefined> {
    const changes = await json<{ sha: string; parent: string | null }[]>(
      this.api,
      `repos/${this.repo}/commits?sha=${main}&path=${MANIFEST_FILE}&per_page=30`,
      "[.[]|{sha,parent:.parents[0].sha}]",
    );
    for (const { sha, parent } of changes) {
      if (
        manifestVersion(await this.file(MANIFEST_FILE, sha)) === version &&
        (parent === null ||
          older(
            manifestVersion(await this.file(MANIFEST_FILE, parent)),
            version,
          ))
      ) {
        return sha;
      }
    }
    return undefined;
  }

  private async tag(version: string): Promise<string | undefined> {
    const refs = await json<{ ref: string; sha: string; type: string }[]>(
      this.api,
      `repos/${this.repo}/git/matching-refs/tags/v${version}`,
      "[.[]|{ref,sha:.object.sha,type:.object.type}]",
    );
    const found = refs.find(({ ref }) => ref === `refs/tags/v${version}`);
    return found?.type === "tag"
      ? line(
          this.api,
          `repos/${this.repo}/git/tags/${found.sha}`,
          ".object.sha",
        )
      : found?.sha;
  }

  private async range(
    base: string,
    main: string,
  ): Promise<ReleaseFacts["range"]> {
    const commits: ReleaseCommit[] = [];
    for (let page = 1; ; page += 1) {
      const read = await json<ReleaseFacts["range"]>(
        this.api,
        `repos/${this.repo}/compare/${base}...${main}?per_page=100&page=${page}`,
        "{total:.total_commits,commits:[.commits[]|{sha,message:.commit.message}]}",
      );
      commits.push(...read.commits);
      if (read.commits.length === 0 || commits.length >= read.total) {
        return { total: read.total, commits };
      }
    }
  }

  private async history(
    main: string,
    version: string | undefined,
  ): Promise<History> {
    const releaseBase =
      version === undefined ? undefined : await this.releaseBase(main, version);
    return {
      releaseBase,
      tag: version === undefined ? undefined : await this.tag(version),
      range:
        releaseBase === undefined
          ? { total: 0, commits: [] }
          : await this.range(releaseBase, main),
    };
  }

  async facts(pr: number): Promise<ReleaseFacts> {
    const pull = await json<ReadPull>(
      this.api,
      `repos/${this.repo}/pulls/${pr}`,
      "{title,body,state,merged,mergeCommit:.merge_commit_sha,base:.base.ref,headRef:.head.ref,headRepo:.head.repo.full_name,headSha:.head.sha,author:{login:.user.login,type:.user.type}}",
    );
    const main = await this.mainAt(pull);
    const head = await this.head(pull.headSha);
    const parent = head.parents[0] ?? head.sha;
    const atMain = await this.files(main);
    const { state, merged, base, headRef, headRepo, author, title, body } =
      pull;
    return {
      repo: this.repo,
      pull: { state, merged, base, headRef, headRepo, author, title, body },
      head,
      ahead: await json(
        this.api,
        `repos/${this.repo}/compare/${main}...${head.sha}?per_page=2`,
        "{total:.ahead_by,commits:[.commits[].sha]}",
      ),
      parentOnMain: ["ahead", "identical"].includes(
        await line(
          this.api,
          `repos/${this.repo}/compare/${parent}...${main}?per_page=1`,
          ".status",
        ),
      ),
      headMoves: await this.headMoves(head.sha),
      atParent: await this.files(parent),
      atMain,
      atHead: await this.files(head.sha),
      config: await this.file("release-please-config.json", main),
      ...(await this.history(main, manifestVersion(atMain.manifest))),
    };
  }
}

function older(before: string | undefined, version: string): boolean {
  return (
    before === undefined ||
    before.localeCompare(version, "en", { numeric: true }) < 0
  );
}

export function gatherReleaseFacts(
  api: Api,
  repo: string,
  pr: number,
): Promise<ReleaseFacts> {
  return new Reader(api, repo).facts(pr);
}

export async function activeReleaseRun(
  api: Api,
  repo: string,
): Promise<ReleaseRun | undefined> {
  const runs = await json<ReleaseRun[]>(
    api,
    `repos/${repo}/actions/workflows/release.yaml/runs?branch=main&per_page=100`,
    "[.workflow_runs[]|{status,url:.html_url}]",
  );
  return runs.find(({ status }) => status !== "completed");
}
