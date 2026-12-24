package dev.kore.agentruntime.config

import dev.kore.agentruntime.result.WorkPhase
import dev.kore.agentruntime.result.WorkRecord
import dev.kore.agentruntime.result.WorkView
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock

class WorkRecordsWiringTest {
    @TempDir
    lateinit var volume: Path

    private val settings by lazy {
        AgentRuntimeSettings(
            sizes =
                AgentRuntimeSettings.Sizes(
                    AgentRuntimeSettings.Dimensions(4, 4),
                    AgentRuntimeSettings.Dimensions(4, 6),
                ),
            warmPool = 0,
            quotas = emptyMap(),
            quotasDefault = 0,
            expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
            links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
            kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
            pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
            substrate = AgentRuntimeSettings.Substrate(records = volume.toString()),
        )
    }

    private fun keepOne(substrate: Boolean) =
        TicketWorkConfiguration()
            .workRecords(if (substrate) onSubstrate() else FakeSandboxCluster(), settings, Clock.systemUTC())
            .keep(WorkRecord("org", "s1", "b".repeat(40), WorkView(7, WorkPhase.WORKING)))

    private fun onSubstrate() =
        SubstrateSandboxCluster({ error("no call") }, settings.substrate, SandboxRecordFiles(volume))

    private fun filesOnTheVolume() =
        Files.walk(volume).filter(Files::isRegularFile).map { volume.relativize(it).toString() }.toList()

    @Test
    fun `keeps the work in a subdirectory of the sandbox records, where no sandbox record is read`() {
        keepOne(substrate = true)

        assertEquals(listOf("work/work.json"), filesOnTheVolume())
    }

    @Test
    fun `writes no file without Substrate`() {
        keepOne(substrate = false)

        assertEquals(emptyList<String>(), filesOnTheVolume())
    }
}
