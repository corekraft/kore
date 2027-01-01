package dev.kore.agentruntime.config

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.work.TicketSources
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class TicketWorkWiringTest {
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 2,
        quotas = mapOf("factory" to 5),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    @Test
    fun `a service whose cluster is not Substrate gives no ticket work, so the route answers WORK_OFF`() {
        val unread = TicketSources { error("no ticket is read when the cluster is not Substrate") }

        assertNull(AgentRuntimeConfiguration().ticketWork(FakeSandboxCluster(), settings, unread, FlagSource { _, _ -> false }))
    }
}
