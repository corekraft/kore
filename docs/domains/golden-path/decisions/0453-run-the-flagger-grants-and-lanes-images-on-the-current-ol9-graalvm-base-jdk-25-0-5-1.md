---
status: accepted
summary: The flagger, Grants and lanes images move from the OL9 GraalVM base of JDK 25.0.2 to the OL9 base of JDK 25.0.5.1. The digest pins the base, which matches the agent-runtime service image. The images use Spring Boot 4.1.4. From 2026-12-29 the credential provider image uses the same base ([chore(golden-path): three images move to the OL9 GraalVM base of JDK 25.0.5.1](https://github.com/corekraft/kore/pull/9615)). The Kotlin BFF template moves later, in its own change, after a live run of its image.
date: 2026-12-28
last-verified: 2026-12-29
---

# Run the flagger, Grants, lanes and credential provider images on the current OL9 GraalVM base, JDK 25.0.5.1

Refines: [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md).

Follows: [Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1](0426-run-the-agent-runtime-service-image-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md), which moved the agent runtime first.

## Context

[Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) pins the Oracle Linux 9 line of GraalVM CE JDK 25.0.2 as the Jib base of the Kotlin BFF template. The flagger service in `apps/flagger`, the Grants service in `apps/grants` (Jib and its Dockerfile) and the lanes service in `apps/lanes` use the same base.

[Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1](0426-run-the-agent-runtime-service-image-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md) moved the agent runtime to the OL9 base of JDK 25.0.5.1 first, pinned by digest, with Spring Boot 4.1.4.

The Kotlin BFF template publishes its image. So it moves in its own pull request, after a live run of its image. Until then it keeps the JDK 25.0.2 base and Spring Boot 4.1.2. The flagger, Grants and lanes images stay dark, and this record moves them without a change to the template.

The Undercurrent BFF in `apps/undercurrent/bff` moved to this base in its own change. That change is [build(undercurrent): move the page server to Spring Boot 4.1.4 and a newer JDK base image](https://github.com/corekraft/kore/pull/9309). It is not part of this record.

On 2026-12-29 the credential provider image in `apps/credential-provider` moves to the same base. That change is [chore(golden-path): three images move to the OL9 GraalVM base of JDK 25.0.5.1](https://github.com/corekraft/kore/pull/9615).

## Decision

- The Jib base of the flagger, Grants and lanes images is `ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49`. It is the base that [Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1](0426-run-the-agent-runtime-service-image-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md) names.
- The Grants Dockerfile uses the same base in both of its stages.
- The credential provider Dockerfile in `apps/credential-provider` uses the same base in both of its stages from 2026-12-29. That change is [chore(golden-path): three images move to the OL9 GraalVM base of JDK 25.0.5.1](https://github.com/corekraft/kore/pull/9615).
- The Spring Boot Gradle plugin and the Spring Boot starters of the flagger, Grants and lanes, and the Spring Boot BOM of the lanes mcp subproject, are 4.1.4.
- A Jackson 2 `constraints` block sits in an image's build only where a Jackson 2 artifact is on that image's runtime class path. Lanes has one. The flagger and Grants have none.
- The accepted list `apps/lanes/image-secret-scan-accepted.json` holds 19 entries for the image `bff`, for the 19 path-and-rule pairs of the lanes image on the new base. Each entry holds its `sha256` from the lanes image.
- The Kotlin BFF template moves to the same base in its own pull request, after a live run of its image.
- The rest of [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) stands.

## What is proven

- On 2026-12-28 the specs that compare the flagger, Grants and lanes bases with the pinned literal pass. Each one failed before the change.
- On 2026-12-28 each of the specs that compare Spring Boot pins for the flagger, Grants and lanes passes. Each one failed before the change.
- On 2026-12-28 the compatibility table names the digest and the `crane` resolution of the new base.
- On 2026-12-28 `gradle test` passed for the flagger (744 tests), Grants (206) and lanes (785), with no failure.
- On 2026-12-28 the runtime class path of lanes holds Jackson 2 core, databind and jsr310, resolved at 2.21.9 and 2.22.0 through the OpenFeature provider and the Spring Boot BOM. Lanes pins those three artifacts to 2.22.3 in a `constraints` block, and `gradle test` passed with the block.
- On 2026-12-28 the runtime class path of the flagger and of Grants holds no Jackson 2 core, databind or jsr310. Their builds have no block. Each holds `jackson-annotations`, which the block does not pin, as agent-runtime does not.
- On 2026-12-29 the flagger, Grants and lanes images build with Jib on the new base. The build log of the three images is `/home/agent/lanes/pi/prestart-9615.log`.
- On 2026-12-29 the lanes image builds from the clean tree at head `d9f2ac8ba`, with image id `sha256:f01e24f4cebb28c82c757c560f3494c4afa6b9f90a4c5ad68ed2d4bfb4871580` and tar SHA-256 `1556ba8ce01c186429ed1c27e1374b19b125b9c0b76fe63cf5bac292df2a2633`, recorded in `/home/agent/lanes/pi/9615-run/build-record.txt`.
- On 2026-12-29 the lanes image scan with the accepted list `apps/lanes/image-secret-scan-accepted.json` ends with exit 0, 19 accepted lines and no finding. The scan log is `/home/agent/lanes/pi/9615-run/verify-scan.log`; `/home/agent/lanes/pi/9615-run/verify-scan-out.txt` names image `bff` and tar SHA-256 `1556ba8ce01c186429ed1c27e1374b19b125b9c0b76fe63cf5bac292df2a2633`.
- On 2026-12-29 at 11:25Z the credential provider image builds with `docker build` from `apps/credential-provider` on the new base, with exit 0. A plain container then starts with no settings, exits 0 and prints "credential provider is off: KORE_CREDENTIAL_PROVIDER_ENABLED is not true, so no server starts". The log is `/home/agent/lanes/pi/9615-run/provider-start.log`.

## What is not proven

- The Jib image build of the Kotlin BFF template is not run yet.
- The versions that the 4.1.4 BOM manages, such as Spring Core, Spring Security and Flyway, are not read yet from a dependency report of the test class path.
- The x86-64-v2 start of the new base on a host with x86-64-v2 CPUs and no AVX2 is not proven. The live run that [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) names remains the proof of that start.
- The Kotlin BFF template is not moved by this record. Its base, its Spring Boot pins and its live run are owed in its own pull request.

## Consequences

- Each base digest change is a change in the image that it builds. Rollback is a revert of the digest, of the Spring Boot pins, of the Jackson block and of `apps/lanes/image-secret-scan-accepted.json`, in the same commit.
- None of the three images is published by this record. The flagger, Grants and lanes images stay dark, as their specs require. No flag is turned on.
