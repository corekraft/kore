---
summary: Each environment declares typed, validated settings for how it is built, in place of the environment flags that can never retire.
hypothesis: A typed setting for each lasting difference between environments lets every flag be temporary, because a flag then means only that a behaviour is not proven yet.
expected-outcome: The flag manifest has no environment flags, each lasting difference is a declared setting with an owner and a schema, and a removed flag never forces one behaviour on an environment that must differ.
measurement: Count the environment entries and the notApplicable marks in infra/catalog/flags.yaml before the change and after it, and count the settings that validation checks in each overlay.
safety-pattern: expand-contract
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/3898
---

# Idea 0147: Per-environment settings are a platform capability

## Why

The owner asked for this on 2026-12-08, after the decision to
[retire a feature or harness flag as soon as it is proven in local](https://github.com/corekraft/kore/issues/3894).
That decision makes a flag temporary. Some differences between environments are
not temporary, and today they use the same on or off flags.

## What uses flags today

- **Environment flags that never retire:** `in-cluster-ca`,
  `k3s-registry-trust`, `k3s-kubelet-reserves`, `registry-tailnet-forward` and
  `local-image-reuse`.
- **Feature flags with a `notApplicable` mark:** for example, `database-routes`
  and `otlp-route` do not apply to vps. If the flag goes away, this fact needs
  a different place.

## The capability

- The platform declares each setting one time: its name, type, permitted
  values, default and owner.
- Each environment overlay gives its values. Validation refuses an unknown
  setting or a bad value before a command touches a cluster.
- A setting can hold a choice, such as the certificate issuer, and not only on
  or off.
- A command shows the settings of one environment and where each value comes
  from.
- Each setting names the decision behind it, and each value has a commit.
  [Trace a running behavior back to the decision behind it](0148-behavior-lineage.md)
  uses these links to show why two environments differ.
- Applications do not read these settings. They stay provider-neutral.

## Questions for the grilling

- Does a change to a setting in a live environment need a recorded outcome, as
  an environment flag does today?
- Which overlay fields, such as the platform domain, are already settings and
  must move to the same model?
- Which product owns the capability: Catalog engine, or Evidence and activation?
- Must the first settings exist before the first flag with a `notApplicable`
  mark retires?
