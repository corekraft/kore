import { describe, expect, it } from "vitest";
import { checkDeliveryBash } from "../../src/hook/index.js";

interface Case {
  name: string;
  root: string;
  cwd: string;
  command: string;
}

const verdict = ({ root, cwd, command }: Case) =>
  checkDeliveryBash("writer", false, command, root, cwd);

const FALSE_BLOCKS: Case[] = [
  {
    name: "a URL in a redirecting command (log record 43)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3345-identity",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3345-identity",
    command:
      'for i in 1 2; do helm template grafana grafana --repo https://grafana.github.io/helm-charts --version 10.5.15 2>.kore/issue-3345/helm-$i.stderr | grep -E "admin-password:" | sha256sum; done; echo "exit-stderr: $(wc -c < .kore/issue-3345/helm-1.stderr) bytes"; helm template grafana grafana --repo https://grafana.github.io/helm-charts --version 10.5.15 2>/dev/null | grep -n "randAlphaNum\\|adminPassw',
  },
  {
    name: "a URL in a redirecting command (log record 141)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3796-cosign",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3796-cosign",
    command:
      'mise exec -- cosign verify --allow-http-registry --certificate-identity "https://github.com/corekraft/kore/.github/workflows/app-images.yml@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" 127.0.0.1:5055/kore-test/unsigned:1 > /dev/null 2> .kore/scratch/v2.err; echo "exit=$?"; cat .kore/scratch/v2.err; echo ==; mise exec -- cosign verify --allow-http-registry --certificate-identity x --certificate-oidc-i',
  },
  {
    name: "a sed script (log record 4)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3582-queue-app",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3582-queue-app/tools/harness/src/cli",
    command:
      "sed -i '7{/^$/d}' queue-merge-full.ts && wc -l queue-merge-full.ts && sed -n 5,9p queue-merge-full.ts",
  },
  {
    name: "a sed script (log record 12)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-delivery",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-delivery/tools/kore",
    command:
      "cd /home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-delivery && sed -i '/shellcheck/d' .kore/cmp/compare.sh && mkdir -p .kore/cmp/main && git archive origin/main infra/charts/golden-path-delivery | tar -x -C .kore/cmp/main && bash .kore/cmp/compare.sh",
  },
  {
    name: "a sed script (log record 14)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1568-policy",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1568-policy",
    command:
      'SCR=/tmp/claude-1001/s/705247824596/scratchpad/extracted; cd $SCR && sed \'s/"example-org\\/payments"/"example-org\\/checkout"/\' input-ok.json > input-bound.json && echo "bound (expect true):" && opa eval -d kore-app-attestations-checkout.rego -i input-bound.json --v0-compatible --format raw \'data.sigstore.isCompliant\' && echo "one other repo (expect false):" && opa eval -d kore-app-attestations-chec',
  },
  {
    name: "a sed script (log record 32)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3637-merge",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3637-merge/tools/harness/src",
    command:
      'sed -i \'85{/"approvedAfter",/d}\' judge/index.spec.ts && sed -i \'s/^    "approvalText",$/    "approvalText",\\n    "approvedAfter",/\' judge/index.spec.ts && sed -i \'s/  it("ignores an owner approval, since only a judge approval clears the judge.s own send-back", () => {/  it("counts an owner approval newer than the send-back, since the owner may clear a send-back", () => {/\' judge/verdict-trail-judg',
  },
  {
    name: "a sed script (log record 48)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3268-no-default-advisor",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3268-no-default-advisor/tools/harness/src",
    command:
      "cd /home/agent/development/corekraft/kore/.claude/worktrees/issue-3268-no-default-advisor/tools/harness/src/decision && sed -i '/^\\s*GATE_OFF,$/d' inbox-route.spec.ts && grep -c \"GATE_OFF\" inbox-route.spec.ts; wc -l inbox-route.spec.ts inbox.spec.ts",
  },
  {
    name: "a sed script (log record 53)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/record-delivery-rollback",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/record-delivery-rollback",
    command:
      "sed -i -e '/^<<<<<<< HEAD$/d' -e '/^=======$/d' -e '/^>>>>>>> origin\\/main$/d' docs/index.md && grep -c -E \"^<<<<<<<|^=======|^>>>>>>>\" docs/index.md; grep -n \"0141-\" docs/index.md | cut -c1-120; git add docs/index.md && git status --short | grep -v \"^M \\|^A \" ; echo staged",
  },
  {
    name: "a sed script (log record 89)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3820-identity",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3820-identity",
    command:
      'grep -n "headTree(undefined)" tools/harness/src/cli/identity-values.spec.ts && sed -i \'s/headTree(undefined)/headTree(null)/\' tools/harness/src/cli/identity-values.spec.ts && grep -n "headTree(null)" tools/harness/src/cli/identity-values.spec.ts',
  },
  {
    name: "a sed script (log record 145)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3449-leave-charter-gate",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3449-leave-charter-gate",
    command:
      "sed -i 's/02(?:15|22)/02(?:15|21)/' tools/harness/src/judge/charter-paths.ts && (cd tools/harness && timeout 300000 npx vitest run src/judge/charter-paths.spec.ts 2>&1 | grep -E \"Tests|FAIL|✗|×\" | head -12); git checkout -- tools/harness/src/judge/charter-paths.ts && git status --short | cat",
  },
  {
    name: "a sed script (log record 161)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/react-switch",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/react-switch/.kore/proof",
    command:
      "id=$(docker run -d --rm --name react-switch-postgres -p 127.0.0.1:0:5432 -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=undercurrent postgres:18-trixie) && echo \"$id\" > postgres.cid && docker port \"$id\" 5432/tcp | head -1 | sed 's/.*://' > postgres.port && echo \"postgres $id port $(cat postgres.port)\"; grep -E 'exit|BUILD' ../check-full.log | grep -v '✔' ",
  },
  {
    name: "an environment assignment before the command (log record 117)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3529-bff",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3529-bff",
    command:
      'cd /home/agent/development/corekraft/kore/.claude/worktrees/issue-3529-bff/undercurrent-app/bff && JAVA_HOME=/home/agent/.local/share/mise/installs/java/temurin-25.0.2+10.0.LTS ./gradlew --no-daemon test > /tmp/claude-1001/s/680915867412/scratchpad/gradle-red.log 2>&1; echo "exit=$?" >> /tmp/claude-1001/s/680915867412/scratchpad/gradle-red.log',
  },
  {
    name: "a glob in a path (log record 25)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3588-fix",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3588-fix",
    command:
      'grep -rhoE "(docs/)?(domains/[a-z-]+/)?decisions/0[0-9]{3}-" docs --include=*.md -l | head -1; for d in $(ls -d docs/domains/*/decisions docs/decisions 2>/dev/null); do ls $d; done | grep -oE "^0[0-9]{3}" | sort -u | tail -3; sed -n 570,585p docs/decisions/classification.yaml; grep -n "0205\\|0229" docs/decisions/classification.yaml',
  },
  {
    name: "a glob in a path (log record 122)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3258-git",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3258-git",
    command:
      'cat tools/harness/src/flag/index.ts; echo ====SPEC; cat tools/harness/src/flag/index.spec.ts | head -80; echo ====ADRMAX; (ls docs/decisions docs/domains/*/decisions 2>/dev/null) | grep -o "^0[0-9]*" | sort -n | tail -3; echo ====MISE; grep -n "test-related\\|test-integration-harness\\|typecheck\\|\\[tasks" mise.toml tools/harness/mise.toml 2>/dev/null | head; ls tools/harness | head -30',
  },
  {
    name: "$(pwd) in a redirect (log record 57)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3258-adr",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3258-adr",
    command:
      'echo "== remaining old refs =="; git grep -n -I \'the-judge-writes-a-verdict-manifest\' -- . | grep -v \'0228-the-judge\' ; git grep -n -I -E \'ADR 0226|0226-the-judge\' -- . ; echo "== run kb-check =="; mise run kb-check -- --strict > "$(pwd)/.kore-kbcheck.out" 2>&1; echo "exit $?"; tail -40 .kore-kbcheck.out',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 3)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3582-queue-app",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3582-queue-app",
    command:
      'gh pr list --repo corekraft/kore --state merged --label shape:dev-tooling --limit 3 --json number,title,body 2>/dev/null | node -e \'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));for(const p of d){console.log(p.number,p.title);console.log((p.body.match(/^(Safety pattern|Idea|Expand step):.*$/gm)||[]).join("\\n"));console.log("--")}\'',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 16)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/down-minute-barrel-rule",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/down-minute-barrel-rule",
    command:
      'grep -n -A6 \'test-barrel-rule\' mise.toml .mise.toml 2>/dev/null | head -40; echo "--- harness scripts"; node -e \'const p=require("./tools/harness/package.json");console.log(Object.entries(p.scripts).filter(([k])=>/barrel|test/.test(k)))\'; echo "--- kore barrel script"; node -e \'const p=require("./tools/kore/package.json");console.log(p.scripts["test:barrel-rule"])\'; ls tools/kore/node_modules/.bin',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 100)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3578-sendback-repo",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3578-sendback-repo",
    command:
      'for n in 3608 3610; do gh pr view $n --repo corekraft/kore --json number,title,body 2>/dev/null | node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(j.number,j.title);console.log(j.body.split("\\n").filter(l=>/Safety pattern|Idea:|Expand step|Refs|Closes/.test(l)).join("\\n"))})\'; echo ---; done; sed -n 38,46p tools/harness/src/judge/verdict.ts',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 113)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-2879-scan",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-2879-scan",
    command:
      'gh pr list --state open --limit 200 --json number,title,headRefName,files 2>/dev/null | node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s)){const f=(p.files||[]).map(x=>x.path).filter(x=>/workflows|app-images|environments\\/vps/.test(x));if(f.length)console.log(p.number,p.title,f.join(","))}})\'; echo done',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 151)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/prober-requires-dns",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/prober-requires-dns",
    command:
      'for e in local vps managed-example; do git show 5cf802fed:infra/environments/$e/environment.yaml > /tmp/claude-1001/s/435702561647/scratchpad/base-$e.json; node -e \'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log("ok", process.argv[1].split("/").pop())\' /tmp/claude-1001/s/435702561647/scratchpad/base-$e.json 2>&1 | tail -1; done',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 169)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-valuefiles",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-valuefiles",
    command:
      'node -e \'const p=require("./tools/kore/package.json");console.log(Object.keys(p.scripts).filter(k=>/check|type|lint/.test(k)).join(" "))\'; timeout 600 npm --prefix tools/kore run check > /tmp/claude-1001/s/997613286094/scratchpad/check.txt 2>&1; echo "check exit $?"; tail -5 /tmp/claude-1001/s/997613286094/scratchpad/check.txt',
  },
  {
    name: "an inline script with a regex or a path suffix (log record 88)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3573-fix",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3573-fix",
    command:
      'mkdir -p .kore && git check-ignore -v .kore/diagram-3598.mmd; gh pr view 3598 --json body --jq .body > .kore/pr-3598-body.md && node -e \'const fs=require("fs");const b=fs.readFileSync(".kore/pr-3598-body.md","utf8");const m=b.match(/```mermaid\\n([\\s\\S]*?)```/);if(!m){process.exit(1)}fs.writeFileSync(".kore/diagram-3598.mmd",m[1]);console.log("ok",m[1].split("\\n").length,"lines")\'',
  },
  {
    name: "a closing tag in a printf string (log record 106, the segment of its reason)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3796-proof",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3796-proof/tools/kore",
    command: "printf '<h1>changed</h1>\\n' > web/index.html",
  },
  {
    name: "a scheme-relative URL in a printf string (log record 51, the segment of its reason)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3459-css",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3459-css",
    command:
      "S=/tmp/claude-1001/s/795579407794/scratchpad; printf %s '<svg><style><style></style>a{background:u&#114;l(//evil.example/x.png)}</style></svg>' > $S/bypass1.html",
  },
  {
    name: "a cat heredoc whose body holds arrow functions (log record 97)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3826-listeners",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3826-listeners/tools/kore",
    command:
      "git checkout HEAD -- src/platform/golden-path-args.spec.ts && cat >> src/platform/golden-path-args.spec.ts <<'EOF'\n\nconst listened = (externalGateway?: { name: string; namespace: string }) =>\n  goldenPathArgs(\n    {\n      ...fakeRepository(),\n      goldenPathDelivery: {\n        ...golden,\n        serviceListenerSets: true,\n        ingress: {\n          ...golden.ingress,\n  );\nargs.some((arg) => /serviceListenerSets/.test(arg));\nEOF",
  },
];

describe("role-worktree: a command from the 2026-12-06 to 2026-12-09 log that touches only its worktree or its scratchpad passes", () => {
  it.each(FALSE_BLOCKS)("allows $name", (c) => {
    expect(verdict(c)).toBeNull();
  });
});
