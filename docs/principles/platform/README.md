# Platform principles

How the platform converges, owns, pins and secures what it runs. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[It just works](it-just-works.md).** One `kore platform up` converges an empty or an existing target to a ready platform. Every change keeps the platform and each app available, except the kernel reboot window. A step is complete only when its readiness checks pass. A failed run stops fast and names the cause.
- **[A change activates in stages, each on proof](change-activates-in-stages.md).** Each change declares a safety pattern and first runs in an observe stage with no effect on users. In each environment it then activates for one user, a group, a percentage, then all users, each stage after recorded proof. Before the last stage, a failure reaches only the users in the current stage. A return to an earlier stage needs no proof. _Audited: `flag-activation`._
- **[Each app requests its desired state from its own repository](app-requests-its-desired-state.md).** An app commits the shape of its target state as data in its own repository and requests it through a Kore API, with no change in the Kore repository. Kore APIs and controllers hold the state and keep the runtime durable.
- **[Coordinate upstream tools, never reimplement them](coordinate-upstream-tools.md).** Kore calls k3d, Helm, kubectl, OpenTofu and controllers and leaves their reconciliation to them.
- **[One owner per resource](one-owner-per-resource.md).** Each resource in Kore has one owner: a domain, a cross-domain product for its integration, or the platform owner. One tool or component in the owner writes the resource, and others use its capabilities through Kore APIs.
- **[Each domain decides with its own experts](each-domain-decides-with-its-own-experts.md).** A researcher, a challenger and a judge from the domain bring its knowledge to each change. A challenger from outside the product tests each reserved question.
- **[Pin everything](pin-everything.md).** Each input that Kore builds or runs has an exact version and a record that traces it, configuration included. An upgrade changes the record and carries its compatibility evidence. One recorded exception.
- **[Applications use open standards](open-standards.md).** Each Kore platform component and each hosted app uses open standards, such as OpenTelemetry, the Kubernetes API, the Gateway API and OCI. Kore makes each vendor concept a domain capability, and each environment selects the vendor.
- **[Deploy often from one trusted release](deploy-often-from-one-trusted-release.md).** A deployment is mechanical and changes no behaviour that users see. Each commit builds once, and the Kore API generates the chart from its data. Each environment runs the same release after a healthy run in the one before. _Audited: `image-digest`._
- **[Secrets live only in the secrets store](secrets-live-in-the-store.md).** The secrets store holds each secret value, encrypted and versioned. The platform injects each value into the app runtime, and no value appears in output. Recorded exceptions only. _Enforced: `secret-path`, `sops-plaintext`._
- **[Fail closed](fail-closed.md).** When Kore cannot prove that an action is safe, it refuses the action and names the cause. Apps that run continue to serve their users. Recorded exceptions only.
- **[Repeated friction improves the tooling](repeated-friction-improves-the-tooling.md).** Friction that occurs more than once is something to improve in the tooling. A tool holds each bias that it can check, and a principle or a skill holds the others.
- **[Everything has a canonical name](everything-has-a-canonical-name.md).** Each thing that a person or an agent can refer to has one name in plain words. A person and an agent use the same name. A number or a code is data for a tool.

Back to [`AGENTS.md`](../../../AGENTS.md).
