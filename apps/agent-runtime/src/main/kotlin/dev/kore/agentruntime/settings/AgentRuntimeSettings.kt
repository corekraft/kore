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
    val serviceImageRepository: String = "ghcr.io/cloudnative-pg",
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

    class Expiry(val idleHours: Int, val aliveHours: Int)

    class Links(val telemetryBase: String, val transcriptBase: String)

    class Kubernetes(val baseUrl: String, val tokenFile: String)

    class Pod(val namespace: String, val runtimeClassName: String, val image: String)

    fun quotaOf(suborg: String): Int = quotas[suborg] ?: quotasDefault
}

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AgentRuntimeSettings::class)
class AgentRuntimeSettingsRegistration
