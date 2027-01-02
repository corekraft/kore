export const usage = `Kore local platform orchestration

Usage:
  kore doctor [--environment local] [--json]   (read-only; reports whether the platform domain is the placeholder or set, never its value, and the run-time values the flags that are on need, read from the environment and then ~/.kore/runtime.env, which must be owner-only)
  kore validate [--environment local] [--platform-image-lock <file>] [--platform-claims <file>] [--record-base <ref>] [--json]   (warnings print as "warning:" lines on stderr and in --json as warnings; they never change the exit status; environment exemptionCheck: audit|enforce, unset reads as audit; --platform-claims checks a JSON array of Organization and Service claims against their schema, offline, and is skipped with a warning while the platform-organization-service-apis flag is off; the app records of the environment (infra/environments/<env>/services/<service>.json and <service>.release.json) are checked against the Service schema that helm renders from the platform-apis chart with service-slo-field set from the environment, and yq reads, and the ServiceRelease schema; while service-slo-field is on, a spec's optional slo (objective, errorQuery and totalQuery) is checked too, and its objective must be above 0 and below 100; and an existing service's organization is compared with --record-base, default origin/main, which is skipped with a warning when it does not resolve; the suborgs of the environment (infra/environments/<env>/organizations/<suborg>.json) are checked against the Organization rules: one level below platform, a required quota, a name that is not reserved, and each suborg's default zone <suborg>.<platform domain> is reported in --json as organizations, and while platform-hostname-ownership is on each suborg must state its internal zone as <suborg>.<internal domain> (spec #1612); the cross-file rules over those records refuse a service whose suborg is not declared, a grant that is not <suborg>/<service> naming an existing service other than the service itself, requests over the suborg quota, and suborg quotas over the environment's committed capacity, and warn when that capacity cannot be judged)
  kore status [--environment local] [--json]   (reports each Organization and Service claim's Ready condition, read-only; exits 1 while one is not ready; reports gated-off, without reading the cluster, while the platform-organization-service-apis flag is off)
  kore cluster up|stop|destroy --environment <name> [--yes] [--purge-data]
  kore cluster status [--environment <name>] [--json]
  kore platform bootstrap|up|gate-check|stop|destroy --environment <name> [--yes] [--purge-data] [--force] [--on-host] [--recover] [--platform-chart-lock <platform-charts.lock.json>] [--platform-template-lock <template-images.lock.json>]   (--on-host is read only by "up", and needs the platform-rollout-apply flag on: it runs the on-host preflight, which checks the cluster context on 127.0.0.1; the locks are read only by "up", and only while platform-argocd-delivery is on, when it is required: kore checks it against the catalog before touching the cluster, composes the kore-config-delivery chart values from the chart lock, the kore-golden-path-delivery values from the template lock, the checked-out commit and the environment, and gives Argo CD the registry's read credential through stdin; with golden-path-databases on, it renders each Service record's spec.databases with the workload chart and refuses an entry the chart does not accept; with golden-path-databases, app-delivery and database-backups all on, it also renders each record's spec.migration, including one with no databases, and refuses a migration the chart does not accept, such as one that needs migration.backup.command, which delivery does not pass yet; with golden-path-signin and golden-path-bff-shared-session on, it refuses a golden-path delivery upgrade that would no longer pass an applied primary database; with release-recovery-argocd-refusal on and kore-config-delivery installed, a canceled upgrade of a release Argo CD owns is refused, naming its git revert, because helm rollback never runs under Argo CD; before that delivery is installed, or with the flag off, it rolls back as before; a managed environment refuses any lock the release did not sign, a main chart lock for one, with or without the flag; "up" for vps first runs a read-only preflight that names every missing prerequisite at once, the sops recipient and its creation rule, the release chart and image locks, tailnet reachability of the kube context, and changes nothing when one is missing; without --on-host, the preflight refuses every vps run with no network check, because the Ansible target kore-vps expired, and names --on-host as the way to run on the host; with platform-recovery-hold on, "up" with --recover is refused, because no command applies the recovery hold yet, and with it off --recover is ignored and "up" runs as a plain up; with platform-recovery-hold on, a plain "up" reads the live sync windows of the platform-configuration AppProject and refuses while a deny-all window is set on it, naming --recover; with database-backups on, "up" first checks the restorable backups of the databases and refuses every rollout before any change until the on-demand backup is built by #1649, because no previous release pins are recorded; with database-backups on, "destroy" requires --yes first, skips the backup guard only when the k3d cluster is proven absent, and otherwise refuses whenever the cluster exists, until the on-demand backup and the restorable-backup readers are built)
  kore platform uninstall <component> --environment <name> [--yes] [--purge-data]   (uninstalls the Helm release of a component whose featureFlag is off, in the environment's configured context; without --yes it removes nothing and names what it would remove; retained data in its namespace needs --purge-data, and a namespace shared with another component is refused; it never prunes and never touches another release)
  kore platform status|render [--environment <name>] [--output <directory>] [--json] [--offline]   (a component gated off by its catalog featureFlag reports gated-off; --offline renders without a cluster: no kubectl call, and manifest components are skipped)
  kore platform fetch-charts --chart-cache <directory> [--json]   (the only online step of the offline render: pulls each third-party chart of the catalog with helm, checks its sha256 against infra/catalog/chart-cache.lock.json, and writes <chart>-<version>.tgz to the directory, replacing a cached file whose sha256 differs with a freshly pulled archive that matches; it refuses a lock that drifts from the catalog before it pulls, and writes nothing for a chart whose archive does not match; it touches no cluster)
  kore platform compose-config-delivery --environment <name> --commit <sha> --output <directory> [--json]   (read-only and local: composes the features of kore-config-delivery from the environment's overlay at --commit, read through git, and writes kore-config-delivery/features.json under the directory; it refuses while config-delivery-composer is off in the environment, naming the flag and writing no file; it refuses a commit git cannot find, and touches no cluster)
  kore platform digest-pr --tag <vX.Y.Z> [--environment <name>] [--json]   (read-only and shadow: reads the six lock assets of the release with gh, checks that each is signed by release automation at its tag, and prints the pull request body that records each asset's sha256 and signer; it opens no pull request and touches no cluster; it refuses unless golden-path-digest-pr is on for the environment, naming the flag that is off, and refuses a release missing one of the six assets)
  kore platform digest-pr --tag <vX.Y.Z> --write --environment nonprod [--json]   (writes infra/environments/nonprod/release-digests.json with the chart and image digest of each entry of the six lock assets; it refuses prod, refuses unless argocd-core-sync-waves is on for nonprod, naming the flag that is off, and refuses a release missing one of the six assets; it opens no pull request and touches no cluster)
  kore platform render --offline [--platform-chart-lock <platform-charts.lock.json>] [--platform-template-lock <template-images.lock.json>] [--throwaway-admin-password-stdin] [--chart-cache <directory>]   (optional: with neither lock the render is unchanged; a given lock is composed the way platform up composes it, and a refused lock stops the render before anything is written; --throwaway-admin-password-stdin reads a throwaway Grafana admin password from stdin, drops one trailing newline and needs --offline; the password is never written to argv, disk or the output, and with none the render is unchanged; a platform with platform-argocd-delivery on needs both to render its delivery releases, and its next step makes them required; --chart-cache <directory> renders each third-party chart from its verified archive in that directory, as kore platform fetch-charts wrote it)
  kore app up <name> --environment <name> [--image-lock <release images.lock.json>]
  kore app down <name> --environment <name> [--json]
  kore app status <name> [--environment <name>] [--json]   (reports degraded when the registry or verifier is down)
  kore data export --environment <name> [--namespace reference] [--json]
  kore data restore --environment <name> --from <file | object key in the backup target> [--into <database>] [--identity <age-key-file>] [--overwrite-data --yes] [--json]   (a key with a slash is pulled from the target with the controller's read credential, decrypted locally, and loaded into the primary; it refuses a PostgreSQL major mismatch before decrypting, and --into names a new scratch database, created beside the live one, which is refused when it already exists, with or without --overwrite-data --yes; a backup under a service path is refused, since only an own backup target writes one and validation refuses own backup targets for good, naming "A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927), before anything is read; it runs only while database-backups is on)
  kore data backup --environment <name> [--service <name>] [--json]   (starts the daily backup job once in the environment's configured context, waits until each backed-up database of --service, or of every service when it is omitted, records a new freshness record, and prints the manifest facts with --json; --service narrows only the wait; the job still dumps every database it is handed; it refuses while a daily backup job is active, names a failed job, an unreachable cluster or a missing manifest, runs only while database-backups is on, and takes the environment lock)
  kore data clone --environment <name>   (not built yet: it refuses, naming database-backups, until its handler is built)
  kore data openbao-restore --environment <name> [--identity <age-key-file>] [--json]   (with openbao-restore-login off it refuses and names openbao-snapshots; with it on it reads the backup target, the newest OpenBao snapshot and the drill record, takes --identity as the age key file, prints those facts with --json, then refuses because decryption and restore are not built)
  kore backup prune --environment <name> [--json]   (deletes the environment's backups past the newest copies its overlay keeps per database, 14 or 3 in nonprod, each object with its manifest and signature, using the controller's read and delete credentials; it lists and verifies first; only a dump set that verifies counts as kept; a snapshot counts by its manifest alone, in each bucket; a complete set that does not verify is never deleted, and prune names it; prune deletes an incomplete dump older than the oldest kept set; when a group is short because a set does not verify, that group keeps everything, prune goes on with the other groups by the same rules, and the run ends with an error; it deletes nothing when a bucket with a dump group has no key in the environment's list in tools/kore/src/cluster/backup-signing-keys.ts, while a snapshot-only bucket needs no key; it then asks for consent on a terminal and refuses without one, nothing is deleted when consent is not given, and it refuses in a job or a pod and while database-backups is off)
  kore backup ledger-copy --environment <name> [--json]   (reads the stage ledger from stdin, encrypts it with age to the environment's recipients in .sops.yaml and stores it in the backup target under the write-only credential; it takes the environment lock and journals the copy; while ledger-offsite-copy is off, or while no credential document exists, it prints a skipped result with a message and reads no stdin and decrypts nothing; it prints the result with --json)
  kore backup write-credential --environment <name> [--database <claim name>] [--json]   (reads one JSON document from stdin with exactly the keys AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, and applies the Secret named by the target's credentials in the kore-backup namespace with kubectl apply --server-side from stdin, only in the vps environment and only for an interim target; no command applies the key for another environment yet; it refuses --database, since "A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927), and validation refuses such an entry while database-backups is on; it takes no value in an argument, prints no value, reports created or updated, and refuses while database-backups is off, before it reads stdin)
  kore backup policy --environment <name> [--json]   (read-only: prints the write-only policy the backup job's credential is attached to in the target, scoped to the environment's prefix; it allows only s3:PutObject and denies every delete and retention right; on an R2 target, which has no bucket policy, it prints the bucket lock instead: the one-bucket Object Read & Write key, the lock of one day less than the overlay's daily copies, 13 days or 2 days in nonprod, and the expiry of those copies, 14 days or 3 days in nonprod; --json names the type of the record, s3 or r2-lock)
  kore local lock-check --platform-chart-lock <platform-charts.lock.json> [--json]   (read-only: packages the checkout's charts offline with the release script, prints one row per handed-over release as name, repository, lock and drift plus a verdict that names each drifted chart and the fix, and exits 1 on any drift; run it before every live proof)
  kore local fetch-lock --output <platform-charts.lock.json> [--commit <sha> | --newest-on-main] [--json]   (read-only: downloads the charts-main artifact of a commit, the checkout's HEAD by default, or with --newest-on-main the newest of the last 30 commits of main that has one, which prints the commit used and the checkout, with gh, and writes its main chart lock to --output for --platform-chart-lock; the artifact is kept 30 days, and the command names the cause and the fix when it has expired or is missing or gh is not signed in; it touches no cluster, and --require-fresh-lock still gates the proof)
  kore local up|down --environment local [--prune [--purge-data]] [--force] [--require-fresh-lock] [--platform-chart-lock <platform-charts.lock.json>] [--platform-template-lock <template-images.lock.json>]   (the locks are read only by "up", and only while platform-argocd-delivery is on, when both are required; "up" also packages the checkout's charts offline and warns when a chart version in the chart lock differs from the checkout's; in kore-local with agent-substrate, agent-runtime-service and local-substrate-opening on, "up" fetches both locks itself into .kore/start-locks, and a flag that the caller gives wins; --require-fresh-lock turns that warning into a refusal before any cluster work, for a proof; see "kore platform")
  kore registry rotate-credentials --environment <name> --yes [--json]
  kore signer swap-key --environment local --yes [--json]
  kore secrets sync --environment local [--rotate --yes]
  kore secrets smtp --environment <name>   (streams {"user": "...", "password": "..."} on stdin into the grafana-smtp Secret that the alert email settings read; run it after the platform is up; the login is never read from a flag, file or config)
  kore secrets tokens --environment <name>   (applies the cloudflare-token Secret of each consumer whose flag is on, external-dns or acme-dns01: sops decrypts its document under infra/environments/<name>/secrets and the value is streamed on kubectl's stdin; a flag that is off applies nothing, and a local environment applies nothing; after a changed external-dns token, "kore platform up" rolls the external-dns release onto it)
  kore secrets backup --environment <name>   (applies the write-only backup credential as the backup job's Secret: sops decrypts its document under infra/environments/<name>/secrets and the values are streamed on kubectl's stdin; the read and delete credentials are never applied; a flag that is off, database-backups, applies nothing)
  kore secrets certificate capture --environment <name> [--write] [--json]   (a dry run by default: lists each cert-manager TLS Secret with its issuer annotations, names and end date, and writes nothing; --write reads each one through kubectl, encrypts it with age to the owner recovery recipient only and stores the ciphertext under certificate-capture/ in the backup target; it refuses unless certificate-capture is on, before any Secret is read; the key is never printed, logged or kept on disk)
  kore trust install --environment local
  kore dns install|uninstall --environment local [--yes] [--json]
  kore journal [--environment <name>] [--limit <n>] [--json]
  kore ops inventory|recovery [--environment local] [--json]
  kore ops upgrade-check|crd-check [--from <release-tag>] [--environment local] [--json]
  kore policy record <constraint> --environment <name> --audit <file|-> [--json]
  kore policy promote|rollback <constraint> --environment <name> [--json]
  kore eval <dir> [--folder <path>] --base <ref> --version <semver>+<sha> --digest sha256:<hex> [--published <file>] [--today <YYYY-MM-DD>] [--carries-plan [--n1-result <success|failure|skipped|cancelled>] [--n1-apply <exe> --n1-previous-suite <exe>]] [--plaintext-scan] [--identity-source]   (runs the deterministic evals on one application repository and prints a JSON report; exits 1 on a failing verdict; see "eval" below)
  kore app-check <dir> --base <ref> [--plaintext-scan] [--identity-source]   (runs the checks of an application pull request: the plaintext scan of "eval", the same code over every tracked file, and the safety-pattern check of each commit from --base to HEAD against its own parent; prints a JSON report and exits 1 on any finding, naming <path>:<line>: <rule> or the commit; see "app-check" below)
  kore lanes-proof up|down [<run name>] [--json]   (up builds the Lanes image at the checkout's commit with the pinned Jib task, starts PostgreSQL, the identity mock and the GitHub mock, which serves the test issues of github-issues.json, runs the migration, then starts Lanes on 127.0.0.1:18080 and prints the commit, the image and the /health URL; down removes the containers, network, volumes and the images of the run; down <run name> removes the containers, network and volumes of that one run and keeps the images; it touches no cluster and needs Docker)
  kore lanes-proof up --example   (up with --example also writes the example goal into the change log after the migration and before Lanes starts: one goal, one lane, five slices with files and two blockers, as nine changes)
  kore lanes-proof token --scopes <list> [--user <name>]   (prints a token of the identity mock that holds the scopes, which Lanes accepts; the run must be up, see kore lanes-proof up)
  kore lanes-proof record --calls <json list>   (runs each call of the JSON list, such as [{"user":"inside-user","scopes":"read","method":"GET","path":"/wayfinder"}], as its user, and prints one Markdown text with the commit, the environment, the users, the calls and the answers; each token is written as <token>; the run must be up, see kore lanes-proof up)
  kore n1 <dir> --base <ref> --apply <exe> --previous-suite <exe>   (runs the N-1 check of one range in its own job: ends at once when the range adds no migration under migrations/, else runs the two executables in the app directory with N1_BASE_COMMIT set to the base and DATABASE_URL set to KORE_EVAL_SCRATCH_DATABASE_URL; prints a JSON verdict; exits 1 on a failure)
  kore images lock --environment <name> --service <name> --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder>   (--frontend is optional: the Service record requires it when the record has no spec.components block or names frontend in it, and the lock refuses it when the record names bff and no frontend; a service with only a bff image gives --bff alone; refuses unless golden-path-app-images and app-image-trust are both on for the environment, and names the flag that is off; --source is the git checkout of the app, and the migrations at the commit in it must be expand-only, so a migration that is not expand-only stops the lock and names its file; reads the Service record's source repository, the trusted app subjects and the app images at the digests given (bff, and frontend when given), and writes the lock entry only when the verdict is ready; an absent image, a failed check or a bad digest or commit leaves the lock file as it was and fails; it builds, signs and pushes nothing, takes the environment lock, and prints the entry with --json)
  kore images copy-app --environment <name> --service <name>   (refuses unless registry-tailnet-forward and app-image-trust are both on for the environment, and names the flag that is off; copies the locked images, their signatures and their attestations through the registry forward, and checks them; a second run copies nothing; takes the environment lock, and prints the result with --json)
  kore images verify-release <file> --environment <name>   (read-only: for each component of a <service>.release.json, runs cosign verify on ghcr.io/corekraft/<service>/<component>@<digest> against the trust.subjects of the environment overlay, reading the registry anonymously, and prints one line per component; a bad signature, a rejected digest (in the rejected list) or a missing attestation names the component and the cause; exits 1 on any failure; --json prints the verdicts as data)
  kore service status <name> [--environment <name>]   (read-only; prints one row for each product and environment that the service is attached to, with its state attached, pending, failed or withdrawn; while the feature kore-api-attachment is off it prints that attachment is off and exits 0; exits 1 when the service has no attachment records)
  kore ticket-work <sandbox id> <ticket number> --service <url> --ca <pem file> --issuer <url> [--address <host>:<port>] [--json]   (signs the person in with the device grant of the client kore-terminal, posts the ticket to the work of the agent sandbox on agent-runtime, and prints its state, code and digest, never a token; --address defaults to 127.0.0.1:8443, the port-forward; --ca is the PEM file that the service certificate is checked against; no token is stored, and running the command again posts the same call and prints the state that the ticket has then)
  kore consent-stop <number> --service <url> --ca <pem file> --issuer <url> [--address <host>:<port>] [--json]   (signs the person in with the device grant of the client kore-terminal, posts the stop of the consent with that number to agent-runtime, and prints its state; only the person of the consent may stop it, and a stop holds across a restart; --address defaults to 127.0.0.1:8443, the port-forward; --ca is the PEM file that the service certificate is checked against)
  kore ticket-work-close <sandbox id> <ticket number> --service <url> --ca <pem file> --issuer <url> [--address <host>:<port>] [--json]   (signs the person in with the device grant of the client kore-terminal, posts the close of the ticket to agent-runtime, and prints the state, code and digest of the closed ticket, never a token; the flags are those of kore ticket-work; a ticket that runs, a checked result that is not taken, or a result with a secret is refused and nothing is closed; the flag agent-runtime.ticket-work-repeat must be on)
  kore relay judge --pr <number> [--json]   (starts the judge of a pull request as one harness session named judge-<number>, with the judge role and the claude-haiku-5-5 model, in the current checkout; it starts the judge only when the pull request is open and a comment whose first line is Runtime proof of head <40 hex> names its head and comes from an owner, a member, a collaborator or the kore writer app; otherwise it starts no judge and exits 1; it names the proof to post only when the proof is missing; a conflicting pull request gets a send-back comment and a ledger event instead of a judge)
  kore app-secret --environment <name> --service <name> --entry <org>/<service>/<key> --name <file name>   (refuses to write anything: application secrets never enter git, not even encrypted, and the secrets API has no route yet, so no other way to enter one exists; it names the runbook and touches nothing)
  kore app-images <dir>   (read-only: validates the application's VERSION file, one semver such as 1.2.3, and its images.json, a non-empty list whose entries are {name, context, dockerfile, carriesPlan} for a Dockerfile image or {name, context, builder: "jib", carriesPlan} for a Jib image, where an entry may declare visibility "public" and any other value is refused, and whose context holds gradlew and build.gradle.kts; the paths stay inside the app and exist, with exactly one carrier when migrations/ exists and at most one otherwise; prints the plan as JSON and exits 1 naming every problem, so the platform's reusable workflow builds only what is declared)
  kore delivery-pass --input <facts.json> [--environment <name>] [--json]   (read-only: decides one delivery pass for the app named in the facts file and prints the decision as JSON; it runs no command, pushes, merges, calls no cluster or Argo CD and writes no file; each part whose flag is off reports skipped, and a part whose flag cannot be read counts as off; --environment picks the overlay that holds the flags and defaults to local; --json is accepted and prints the same JSON)
  kore relay run --goal <issue> --owner <login> [--limit <n>]   (starts the slices of the goal that became free, one writer turn each, with session spawn on claude-haiku-5-5; it reads the goal's slices each minute and starts a slice's turn once a finish frees it; --limit caps the live terminals and defaults to 8; the run record of each goal is in .kore/state/relay; it closes no issue and prints each tick as JSON)
  kore ticket-result unpack <result.json> <repository> <worktree>   (checks one result file and unpacks it into a new worktree of the repository, detached at the base the result names: it adds the worktree with git worktree add and refuses each path that the result's ticket may not change. A ticket may change only .md files below docs/, outside docs/agents/, and not named AGENTS.md or CLAUDE.md. A ticket with a code way may change only the files that the code way lists, and may delete none. It writes the listed files, removes the deleted ones and runs the secret scan of the written files; it runs nothing of the result, makes no commit and prints {"digest", "files"} as JSON; a refusal removes the worktree it added)
  kore ticket-result commit <result.json> <worktree> --digest <sha256 hex> --message <subject>   (commits the named files of the result in the worktree with git commit, so the repository's commit hooks run; it commits only when the digest matches both the result and the worktree and no other file changed; a refused commit keeps the worktree and prints the next step; prints {"commit"} as JSON)

"cluster destroy" refuses while data labeled platform.kore.dev/retention=Retain
(databases) exists; --purge-data deletes it.

"platform stop|destroy" and "local down" leave a registry port-forward running when
another worktree, or another kore process in this one, started it; --force stops
it anyway. A k3d environment starts none: it reaches the registry by name.

"data export" dumps each retained CloudNativePG database with pg_dump in the
primary, encrypts the stream with age to every recipient that .sops.yaml names for
the environment, and writes only ciphertext plus a manifest (digest, contents,
environment, time) to .kore/exports/<environment>/. It refuses while the
recipient is the placeholder, and while retained volumes exist that the dump
does not cover. "cluster destroy" accepts an unreachable profile only when such
an export still matches its manifest.

"data restore" loads an export into the matching cluster of a fresh profile. It
verifies the digest, decrypts with "age --decrypt --identity" (--identity or
SOPS_AGE_KEY_FILE; Kore never reads the key), and refuses a database that
already holds tables unless --overwrite-data --yes replaces it.

"data restore --from <object key>" pulls one backup from the backup target
(ADR 0155) with the controller's read credential and checks its manifest. It
refuses a PostgreSQL major that differs from the server's before anything is
decrypted, decrypts on the controller only, and streams the dump into the
CloudNativePG primary. --into <database> loads into a new scratch database
created beside the live one, which is left untouched. A name that already
exists is refused before anything is pulled or decrypted, with or without
--overwrite-data --yes, so --into never replaces a database. It runs only while
database-backups is on, and never from a job or a pod.

"app up" deploys only an image that release automation produced: the lock entry's
signer must be a release workflow at a version tag, and cosign verifies that
exact identity before Helm runs. Pass the images.lock.json attached to the
release with --image-lock. A source build runs through "kore local up". Before
installing it clears a failed or canceled earlier attempt (a release that never
deployed is uninstalled, a canceled upgrade is rolled back) and refuses to
uninstall a release whose claim holds retained data.

A mutation queued behind another on the same cluster prints one line naming the
holder's pid, worktree and lock path, then waits ten minutes; "local up" waits
thirty, because a first-time "up" takes 15 to 20. KORE_LOCK_WAIT_MS (whole
milliseconds) overrides both, and a wait that runs out is refused naming the holder.

Before "local up" creates a cluster it checks that each host port the overlay
publishes is free on its loopback address. A taken port is refused before
anything is written or created; the message names the port, the overlay setting
that publishes it, and the process holding it when lsof can tell. A port the
overlay declares "optional": true is not checked.

"app down" uninstalls only the workload release and reports the retained data
(claims and volumes) that remains; with --json it always prints
{ name, retained: [...], warnings? }.

"registry rotate-credentials" replaces the internal registry's push and read
passwords and every enrolled namespace's kore-registry-read pull Secret.
Admission keeps reading signatures throughout (the proxy accepts the old and new
read identity until the pull Secrets are replaced); afterwards the old
passwords get 401. It prints no secret, requires --yes, and is safe to rerun
after a failure.

"signer swap-key" replaces the local cosign key pair and republishes only the
public key to Policy Controller. Images signed with the old key are denied
afterwards until they are signed again (kore app up signs again); the old key is
never trusted alongside the new one. Local key authority only; a managed
environment refuses. It requires --yes and is safe to rerun after a failure.

"trust install" runs "mkcert -install" (which may prompt for your password)
only when the mkcert CA is not already trusted on the host; on macOS it skips
the install when the CA files exist and "security verify-cert" accepts the
root, and on other hosts it always runs it.

"dns install" writes one file, /etc/resolver/<platform domain>, which points that
zone at the platform DNS on loopback (ADR 0132). It shows the file, then runs
"sudo mkdir -p /etc/resolver" and "sudo tee" for it after you confirm, or at once
with --yes; without a terminal it needs --yes. The file starts with a Kore
marker. It is unchanged when already current, and a file without the marker is
never overwritten. "dns uninstall" runs "sudo rm -f" on that file only when it
carries the marker, after the same confirmation. Undo either with the other.

"local up" runs the same install first when the
file is missing or out of date, asking on the terminal before any "sudo" and
failing fast, naming the cause, when you decline. A correct file is left alone
and asks nothing. Without a terminal it asks nothing, finishes the cluster, and
prints the next step ("kore dns install") last; "kore doctor" also reports the
file. A file without the marker is reported and never rewritten. With the flag
off "local up" does not look at the file.

"ops" is read-only and offline. "inventory" lists every pinned tool, component,
image, npm package, and GitHub Action, and fails on a range, a missing digest or
integrity hash, or a tag-pinned Action. "recovery" checks
infra/catalog/recovery.yaml: every stateful component needs a recovery objective
and an export objective needs a restore test. "upgrade-check" compares the
catalog at a release tag (default: the newest v* tag, read with git show) with
this checkout and fails on a downgrade, a skipped Kubernetes minor, a removed
CRD owner, or an application contract change that breaks existing claims.
"crd-check" renders each changed chart's CRDs at both versions (helm template,
no cluster) and fails on a removed CRD, a dropped stored version, an unsafe
storage-version move, or a rollback that cannot read the new version.

"policy" edits Gatekeeper constraints in the repository and never touches a
cluster. Where Argo CD owns the constraint, the change reaches the cluster with
the platform chart lock of that environment; see "Where Argo CD owns the
constraint" in Policy Change Review, Promotion, Rollback, and Exemptions
(docs/operations/policy-changes.md). "record" stores the timestamp and
violation count from "kubectl get <kind>.constraints.gatekeeper.sh <name>
--output json" (a file, or - for stdin) as the environment's promotion evidence
in infra/policies/gatekeeper/promotions/<constraint>.json. "promote" moves one
dryrun constraint to deny only when that evidence shows zero violations and is
under 14 days old. "rollback" sets one constraint back to dryrun and keeps its
evidence. Review the resulting diff in a pull request.

"eval" checks one candidate of an application in its own repository, with git
and no network. It reads flags.yaml at the app root, the Safety-pattern trailer
of the head commit, the files changed from --base to HEAD, and --published (a
JSON object of version to digest). Without --folder, <dir> is the app: eval
takes the app's folder from git rev-parse --show-prefix of <dir>, so an app
checkout such as <repo>/apps/undercurrent works as <dir>, and a <dir> at the
repository root is the whole repository. With --folder <path>, <dir> is the
repository and the app is that folder inside it, such as apps/undercurrent:
each read, path and commit is the app's, and the plaintext scan and N-1 steps
run in the folder. It refuses a flags.yaml that is not schema-valid: a service-prefixed flag name,
default false, an owner, a safety
pattern of no-behaviour-change, feature-flagged, dark-launched or
expand-contract, an expiry date as YYYY-MM-DD, and a complete rollout (kind flag,
canary or dark-launch; criteria; soakHours of at least 1). It refuses a pattern
the diff contradicts: a migration under migrations/ forces expand-contract, a new
flag forces feature-flagged, and only tests and docs may claim no-behaviour-change.
A commit that only turns a flag on declares activation: it passes when it changes no
file of the app but tests and docs, and the report then attests no-behaviour-change.
"app-check" still refuses activation.
It refuses a version already published for another digest. A flag past its
expiry only warns and never fails. --version is the manifest semver plus the
commit SHA; --digest is the candidate image's sha256.

The migration checks run only for the image that carries the plan, given
--carries-plan; every other image attests the empty plan and reads no migration.
A migration is a .sql file under migrations/, one migration per file, and is
expand only when every statement is on the allowlist: CREATE TABLE, ALTER TABLE
ADD COLUMN that is nullable or has a default, ALTER TABLE ADD CONSTRAINT NOT
VALID, and CREATE INDEX CONCURRENTLY that is not unique. Any other statement,
any unreadable file and any non-.sql file is a contract. Migrations are
append-only: a modified, renamed or deleted file under migrations/ is refused.
A normal release carries only expand migrations. A contract ships alone, named
by git trailers on the head commit, beside Safety-pattern (which it must set to
expand-contract): Contract-release: data or code, Contract-last-used:
<semver>+<sha> (an earlier release) and Contract-soak-hours: a positive number
of hours. A data contract carries contract migrations only and touches nothing
but migrations/ and tests, so flags.yaml is unchanged; a code contract touches
no migration, retires at least one flag the base manifest declares, and adds
none. The eval checks the trailers' shape only; the platform checks the soak.
A release that adds a migration runs the N-1 check: --n1-apply names an
executable that applies the new migrations, and --n1-previous-suite names one
that runs the previous release's suite; both run in the app directory with
DATABASE_URL set to the scratch database URL, which is read from
KORE_EVAL_SCRATCH_DATABASE_URL, never from argv, and is redacted from every
failure. The caller provisions and drops the scratch database; the eval creates
and destroys nothing. Missing N-1 inputs fail the release and name the three.
--n1-result takes the result of the job that ran "kore n1" in its place: only
"success" passes, and any other value fails the release.

With --plaintext-scan the eval scans every tracked file for a plaintext secret
value, encrypted or not, since an application repository holds none (ADR 0167).
TruffleHog 3.99.7, pinned and on PATH, finds literal tokens, and a detector
finds private-key headers and SOPS documents. Each finding fails the candidate
with the form <path>:<line>: <rule>, and no value is ever printed. The scan runs only with
the flag, which is off, so an eval without --plaintext-scan is unchanged.

"app-check" is the check that runs in the pull request of an application, so a
finding stops the pull request and not the release. It reads the same files as
"eval" and runs the same code: with --plaintext-scan the scan of "eval", and the
safety-pattern check of each commit from --base to HEAD, with --identity-source
as in "eval". The caller passes --plaintext-scan when the images job would, and
--base is the merge base of the pull request. It prints {verdict, failures} and
exits 1 when any failure exists.

With --identity-source a no-behaviour-change candidate may change a source file,
when the head commit carries the trailer Identity-test: <path> and the path names a
test file that the same change adds or changes. A change under .github/ alone also
passes. The eval checks only the trailer and the path; the application's own CI job
must run the test, and the test must pass. A missing or wrong trailer fails and
names the trailer. The rule runs only with the flag, which is off, so an eval
without --identity-source is unchanged.

The report is JSON: verdict (pass or fail), failures, warnings, and on a pass
only attestations, three in-toto v1 statements whose subject is the image digest
(name: the version, digest.sha256: the hex without the prefix):
  - predicateType urn:kore:eval-result:v1, predicate {verdict, version,
    safetyPattern, checks, warnings, expiredFlags}
  - predicateType urn:kore:flags-manifest:v1, predicate {service, flags}, where
    each flag is {name, default: false, owner, safetyPattern, expiry, rollout:
    {kind, criteria, soakHours}}
  - predicateType urn:kore:migration-plan:v1, predicate {release, migrationsPath,
    migrations, contract, n1}, where release is none, expand, data-contract or
    code-contract; migrationsPath is migrations/ or null (null for none);
    migrations is [{path, class}] sorted by path, class expand or contract;
    contract is null or {lastUsed, soakHours, retiredFlags}; n1 is passed or
    not-applicable
A failing eval prints no attestations, so there is no payload to sign.

Every mutation requires --environment and is recorded in
.kore/state/journal/<environment>.jsonl. Status, doctor, validate, render, ops,
and journal are read-only and default to local.`;
