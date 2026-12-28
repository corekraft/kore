---
status: accepted
summary: The Kotlin BFF template, the flagger, Grants and lanes images move from the OL9 GraalVM base of JDK 25.0.2 to the OL9 base of JDK 25.0.5.1, pinned by digest and the same as the agent-runtime service image, with Spring Boot 4.1.4; the x86-64-v2 start of the new base is not yet proven on a host.
date: 2026-12-28
last-verified: 2026-12-28
---

# Run the Kotlin BFF, flagger, Grants and lanes images on the current OL9 GraalVM base, JDK 25.0.5.1

Refines: [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md).

Follows: [Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1](0426-run-the-agent-runtime-service-image-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md), which moved the agent runtime first.

## Context

[Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) pins the Oracle Linux 9 line of GraalVM CE JDK 25.0.2 as the Jib base of the Kotlin BFF template. Four other images use the same base: the flagger service in `apps/flagger`, the Grants service in `apps/grants` (Jib and its Dockerfile) and the lanes service in `apps/lanes`. Each of them takes the base of the Kotlin BFF template, and no spec lets them differ.

[Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1](0426-run-the-agent-runtime-service-image-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md) moved the agent runtime to the OL9 base of JDK 25.0.5.1 first, pinned by digest, with Spring Boot 4.1.4.

The Undercurrent BFF in `apps/undercurrent/bff` stays on the JDK 25.0.2 base. It is not in this record.

## Decision

- The Jib base of the Kotlin BFF template is `ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49`. It is the base that [Run the agent-runtime service image on the current OL9 GraalVM base, JDK 25.0.5.1](0426-run-the-agent-runtime-service-image-on-the-current-ol9-graalvm-base-jdk-25-0-5-1.md) names.
- The flagger, Grants and lanes images use the same base tag and digest. The Grants Dockerfile uses it in both of its stages.
- The Spring Boot Gradle plugin and the Spring Boot starters of the template, the flagger, Grants and lanes, and the Spring Boot BOM of the lanes mcp subproject, are 4.1.4.
- A Jackson 2 `constraints` block sits in an image's build only where a Jackson 2 artifact is on that image's runtime class path. The images that have one are named under What is proven.
- The rest of [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) stands.

## What is proven

- On 2026-12-28 the spec that compares the template base with the pinned literal passes, and so do the specs that compare the flagger, Grants and lanes bases with it. Before the change those specs failed, so they test the pins and not a copy of them.
- On 2026-12-28 each of the specs that compare Spring Boot pins passes. Each one fails before the change and passes after it.
- On 2026-12-28 the compatibility table names the digest and the `crane` resolution of the new base.
- On 2026-12-28 `gradle test` passed on the new base and Spring Boot 4.1.4 for the Kotlin BFF template (154 tests), the flagger (744), Grants (206) and lanes (785), with no failure.
- On 2026-12-28 the runtime class path of the Kotlin BFF template and of lanes holds Jackson 2 core, databind and jsr310, resolved at 2.21.9 and 2.22.0 through the OpenFeature provider and the Spring Boot BOM. Both builds pin those three artifacts to 2.22.3 in a `constraints` block.
- On 2026-12-28 the runtime class path of the flagger and of Grants holds no Jackson 2 core, databind or jsr310. Their builds have no block. Each holds `jackson-annotations`, which the block does not pin, as agent-runtime does not.

## What is not proven

- The image builds with Jib on the new base are not run yet.
- The versions that the 4.1.4 BOM manages, such as Spring Core, Spring Security and Flyway, are not read yet from a dependency report of the test class path.
- The x86-64-v2 start of the new base on a host with x86-64-v2 CPUs and no AVX2 is not proven. The live run that [Run the Kotlin BFF on the OL9 GraalVM base so it starts on x86-64-v2 hosts](0144-run-the-kotlin-bff-on-the-ol9-graalvm-base-so-it-starts-on-x86-64-v2-hosts.md) names remains the proof of that start.

## Consequences

- Each base digest change is a change in the image that it builds. Rollback is a revert of the digest, of the Spring Boot pins and of the Jackson block, in the same commit.
- None of the four images is published by this record. The flagger, Grants and lanes images stay dark, as their specs require. No flag is turned on.
