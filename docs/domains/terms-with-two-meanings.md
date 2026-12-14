# Terms with two meanings

Each word below means different things in different domains. Read it in the
sense of the domain you are in; each domain keeps its own meaning, and none of
these is a recommended merge.

- **Domain:** a group of capabilities (product lanes, shared); the bought
  domain names are served under (Names and certificates, _platform domain_ and
  _foreign domain_); a group of code units inside one tool (_code domain_,
  shared).
- **Soak:** the time a release stays active before a contract step may follow
  (Platform releases, _soak_); the time a flag stays on everywhere before it
  may retire (Evidence and activation, _flag soak_); the time a rollout must
  hold its criteria (App flags, _soak window_); the time a last-used release
  must have run before a contract release (Database change safety, _soak
  window_).
- **Release:** a catalog component, the release the catalog declares and the
  engine installs (Catalog engine, _component_); a platform release, a version
  tag of this repository (Platform releases, _platform release_); an app's
  release, as in Database change safety's _contract release_ and _last-used
  release_.
- **Resume:** the engine's resume of a partial run (Catalog engine, _resume_,
  [Release-only `app up` and verified cleanup before resume](catalog-engine/decisions/0063-lifecycle-resume-and-release-only-app-up.md)); an interrupted operation the Kore CLI keeps in its journal (Kore
  CLI).
- **Rollout:** how an app flag is exposed, with its criteria (App flags,
  _rollout_); a run that brings an environment to a release (Platform releases,
  _rollout run_); the Kubernetes rollout of a workload's pods (Kore CLI,
  _rollout feasibility_; Database change safety, _N-1 check_, which names a
  failed rollout's old pods).
- **Contract:** the render-only step of a capability's chain (Factory delivery
  loop, _shape_); a schema change that removes what an earlier release stopped
  using (Database change safety, _contract migration_ and _contract release_).
- **Outcome:** the observed result that closes an idea. Outcomes are Factory
  delivery loop's ([Ideas and outcomes are markdown records mirrored to issues](factory/decisions/0079-idea-and-outcome-records.md)); what a verification outcome proves is Evidence
  and activation's, such as one activation window's verdict for an app flag
  (_app flag outcome_).
- **Window:** the time a host may take its one outage (Host and node,
  _maintenance window_); the period the platform reads an app flag's evidence
  (Evidence and activation, _activation window_).
- **Tier:** the model and effort a role runs at (Factory delivery loop); a data
  service's tenancy level (Data services, [Tier data services between per-claim instances, shared stores, and dedicated tenant stores](data-services/decisions/0048-data-service-tenancy-tiers.md)).
- **Gateway:** the internal or external ingress Gateway (Name serving); the
  central OpenTelemetry Collector that receives OTLP (Telemetry, [Wire telemetry as separate pipelines with bounded cardinality](telemetry/decisions/0019-telemetry-pipeline-wiring.md)).
- **Candidate:** an image digest built and signed but not yet deployed
  (Images and App release pipeline); the ruleset that audit rules sync into
  before promotion (Factory delivery loop, [The main ruleset stays active and audit rules sync into a candidate ruleset](factory/decisions/0090-the-main-ruleset-stays-active-and-audit-rules-sync-into-a-candidate-ruleset.md)).
- **Claim:** a component's claim on CRD groups, and the claims that bind later
  (Catalog engine, _claim_, [Own runtime-installed CRDs by API group, and audit them in status](catalog-engine/decisions/0057-runtime-crd-ownership.md) and [Resources-only releases do not wait on claims that bind later](catalog-engine/decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md)); an app's request for one
  PostgreSQL database (Data services, _database claim_, the
  [shared term](shared-domain-terms-operator-portal-to-kore-cli.md#from-data-services)).
- **Flag:** a command-line option such as `--json` (Kore CLI, _command-line
  flag_); a feature, environment or harness flag everywhere else
  ([shared terms](context-map.md#shared-terms)).
- **Lock:** the environment lock a mutation holds, the
  [shared term](shared-domain-terms-operator-portal-to-kore-cli.md#from-kore-cli) of the Kore CLI and Local environment,
  against a file of pinned versions or digests (Platform releases, _chart lock_,
  _main chart lock_, _release chart lock_; Images, _release lock_).
- **Activation:** the label bootstrap puts on an application namespace (Admission
  policy, _namespace activation_); turning one flag on in one named environment
  (Evidence and activation, _activation_).
- **Application:** the Argo CD Application that binds one release to its chart
  digest (Operator portal and GitOps, _Argo CD Application_); an app and its
  service or repository, in the app model's sense (App model, _app record_,
  _app repository_).
- **Enrollment:** putting a namespace or pod in the ambient mesh with its label
  (Mesh and network security, _mesh enrollment_); Images' inclusion label for
  Policy Controller image admission ([Inventory running platform images before the gate opens](images/decisions/0056-platform-image-inventory.md)), which is not mesh enrollment.
- **Freshness:** whether old proof still fits a candidate (Evidence and
  activation, _evidence freshness_); a backup's last-success record (Data
  protection and recovery, _freshness record_).
- **Group:** the label `group=<name>` that `session spawn` sets on a session
  started as part of a pair (Factory delivery loop, _group_); a realm group that
  mirrors one organization in Keycloak (Identity and access, _realm group_).
- **Identity:** a workload's SPIFFE identity on a mutual TLS connection (Mesh
  and network security, _peer identity_); an age key that decrypts only the
  canary database's backups (Data protection and recovery, _drill-only
  identity_); a workload's principal, the SPIFFE identity an Istio policy
  names (Identity and access, _principal_).
- **Manifest:** the record beside an export or a backup (Data protection and
  recovery, _manifest_); the flag manifest (shared) and an app's `flags.yaml`
  (App flags, _app flags manifest_); the readiness manifest (Catalog engine,
  _readiness manifest_); and a rendered Kubernetes manifest.
- **Host:** the machine the platform runs on: the rented server (Host and node,
  _host_, _host playbook_), and the developer's machine in Local environment
  (_host lease_, _host port mapping_); against a served hostname, the name a
  service is reached at (Name serving, _default host_, _hostname owner_).
- **Handover:** a message from a cheap session to the stronger one that passes
  on a case (Factory delivery loop, _handover_); the one-time
  move of a configuration release from Helm to Argo CD (Portal, _configuration
  handover_).
