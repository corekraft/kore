package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class MarkedWithoutArchiveWholeLifeTest {
    private var now = Instant.parse("2026-12-25T08:00:00Z")
    private val clock = object : Clock() {
        override fun instant(): Instant = now
        override fun getZone(): ZoneId = ZoneOffset.UTC
        override fun withZone(zone: ZoneId): Clock = this
    }
    private val cluster = FakeSandboxCluster()
    private val signIns = object : SignInPort {
        override fun hasSignedIn(id: String) = true

        override fun signOut(id: String) = true
    }
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 4),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val service = SandboxService(
        cluster,
        settings,
        clock,
        object : SandboxIds {
            override fun next(): String = "7"
        },
        NoArchiveAdapter,
        signIns = signIns,
    )

    @Test
    fun `a marked agent sandbox with no archive adapter writes no transcript, telemetry or archive from its start to its delete`() {
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true))

        service.archiveAtWarning("7")
        assertNull(service.records("factory").single().earlyArchive)

        now = now.plus(Duration.ofHours(24))
        ExpirySweeper(service, settings, clock).sweep()

        assertNull(cluster.find("7"))
        assertEquals(
            "The agent sandbox 7 is deleted, because there was no work in it before its idle end. " +
                "No archive of it exists, because no archive adapter is set. The last results were not read. " +
                "End its session in the account settings.",
            service.notices("factory").last().message,
        )
    }
}
