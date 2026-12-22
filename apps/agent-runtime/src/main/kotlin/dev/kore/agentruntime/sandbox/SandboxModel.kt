package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant

data class SandboxSpec(
    val id: String,
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val size: SandboxSize,
    val requestKey: String? = null,
    val services: List<String> = emptyList(),
)

enum class SandboxEnd { EXPIRY }

data class SandboxRecord(
    val spec: SandboxSpec,
    val state: SandboxState,
    val holder: String?,
    val startedAt: Instant,
    val lastActiveAt: Instant,
    val endedBy: SandboxEnd? = null,
    val transcriptUrl: String? = null,
    val telemetryUrl: String? = null,
)

data class SandboxRequest(
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val holder: String,
    val live: Boolean,
    val requestKey: String? = null,
    val services: List<String> = emptyList(),
)

data class SandboxLinks(val telemetry: String, val transcript: String)

data class SandboxView(
    val id: String,
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val holder: String?,
    val state: SandboxState,
    val size: SandboxSize,
    val startedAt: Instant,
    val links: SandboxLinks,
)
