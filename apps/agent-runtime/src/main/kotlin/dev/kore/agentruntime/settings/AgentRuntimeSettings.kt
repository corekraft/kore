package dev.kore.agentruntime.settings

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Configuration

data class SandboxSize(val name: String, val vcpu: Int, val memoryGiB: Int)

@ConfigurationProperties("agent-runtime")
class AgentRuntimeSettings(
    val sizes: Sizes,
    val warmPool: Int,
    val quotas: Map<String, Int>,
    val quotasDefault: Int,
    val expiry: Expiry,
    val links: Links,
    val kubernetes: Kubernetes,
    val pod: Pod,
    val guestExecStdinChunkBytes: Int = 60000,
    val shapeLimits: ShapeLimits = ShapeLimits(),
    val serviceImageRepository: String = "ghcr.io/cloudnative-pg",
    val flagger: Flagger = Flagger(),
    val flagsFile: String = "",
    val consentFile: String = "",
    val substrate: Substrate = Substrate(),
    val suspendEnabled: Boolean = false,
    val undercurrent: Undercurrent = Undercurrent(),
    val grants: Grants = Grants(),
    val transcripts: Transcripts = Transcripts(),
) {
    init {
        require(guestExecStdinChunkBytes in 1..65535) {
            "agent-runtime.guest-exec-stdin-chunk-bytes is $guestExecStdinChunkBytes. Set it from 1 to 65535."
        }
    }

    class Sizes(standard: Dimensions, live: Dimensions) {
        val standard: SandboxSize = SandboxSize("standard", standard.vcpu, standard.memoryGiB)
        val live: SandboxSize = SandboxSize("live", live.vcpu, live.memoryGiB)
    }

    class Dimensions(val vcpu: Int, val memoryGiB: Int)

    class Expiry(
        val idleHours: Int,
        val aliveHours: Int,
        val signInIdleHours: Int = 24,
        val signInAliveHours: Int = 168,
        val sweepSeconds: String = "60",
    ) {
        fun outsideItsLimit(): String? = listOf(
            Triple("sign-in-idle-hours", signInIdleHours.toString(), 24),
            Triple("sign-in-alive-hours", signInAliveHours.toString(), 168),
            Triple("sweep-seconds", sweepSeconds, 60),
        ).firstOrNull { (_, value, most) -> value.toIntOrNull() !in 1..most }
            ?.let { (name, value, most) -> "agent-runtime.expiry.$name is $value. Set it from 1 to $most" }
    }

    class Links(val telemetryBase: String, val transcriptBase: String)

    class Kubernetes(val baseUrl: String, val tokenFile: String)

    class Pod(val namespace: String, val runtimeClassName: String, val image: String)

    class Flagger(val baseUrl: String = "", val keyFile: String = "")

    class Undercurrent(val base: String = "", val tokenFile: String = "")

    class Transcripts(val directory: String = "/var/lib/agent-runtime/transcripts")

    class Grants(
        val clientId: String = "",
        val realmTokenUrl: String = "",
        val realmCaFile: String = "",
        val tokenFile: String = "/var/run/secrets/grants/token",
        val scope: String = "",
    )

    data class Substrate(
        val command: String = "kubectl-ate",
        val kubeconfig: String = "",
        val endpoint: String = "",
        val tokenFile: String = "",
        val router: String = "",
        val routerCredentials: String = "",
        val routerCa: String = "",
        val records: String = "",
        val atespace: String = "",
        val template: String = "",
        val templateFile: String = "",
        val vcpu: Int = 2,
        val memoryGiB: Int = 1,
        val timeoutSeconds: Long = 120,
        val installTimeoutSeconds: Long = 270,
        val startWaitSeconds: Long = 30,
        val terminalIdleSeconds: Long = 900,
        val terminalSessions: Int = 8,
    )

    data class Bounds(val min: Int, val max: Int)

    data class ShapeLimits(
        val vcpu: Bounds = Bounds(2, 7),
        val memoryGiB: Bounds = Bounds(4, 6),
        val timeLimitHours: Bounds = Bounds(1, 24),
        val maxNames: Int = 20,
    )

    fun quotaOf(suborg: String): Int = quotas[suborg] ?: quotasDefault
}

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AgentRuntimeSettings::class)
class AgentRuntimeSettingsRegistration
