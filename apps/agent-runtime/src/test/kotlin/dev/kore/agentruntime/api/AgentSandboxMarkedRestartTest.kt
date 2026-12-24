package dev.kore.agentruntime.api

import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.QuotaExceeded
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.FakeAte
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private val ONE_PLACE = AgentRuntimeSettings(
    sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
    warmPool = 0,
    quotas = mapOf("factory" to 1),
    quotasDefault = 0,
    expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
    links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
    kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
    pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
)

class AgentSandboxMarkedRestartTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()

    private fun cluster() = SubstrateSandboxCluster(
        ate,
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    ) { _, _ -> CommandResult("", "", 0) }

    private fun startMarkedThenRestart(check: Api.() -> Unit) {
        withApi(cluster = cluster()) {
            start(startBody().dropLast(1) + ""","signIn":true}""").andExpect(status().isCreated)
        }
        withApi(cluster = cluster(), check = check)
    }

    @Test
    fun `after a restart, a marked agent sandbox is still marked and an agent client runs no command in it`() =
        startMarkedThenRestart {
            mvc.perform(get("/api/v1/agent-sandboxes/sbx-1"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.signIn").value(true))

            act("sbx-1", "commands", """{"command": "id"}""")
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("SANDBOX_MARKED"))
        }

    @Test
    fun `after a restart, a marked agent sandbox counts against the quota of its suborg`() = startMarkedThenRestart {
        val ids = object : SandboxIds {
            override fun next(): String = "sbx-2"
        }
        val clock = Clock.fixed(Instant.parse("2026-12-22T08:00:00Z"), ZoneOffset.UTC)
        val restarted = SandboxService(cluster(), ONE_PLACE, clock, ids, admission = LocalAdmission())
        val another = SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)

        assertThrows(QuotaExceeded::class.java) { restarted.start(another) }
    }
}
