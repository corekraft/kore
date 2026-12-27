package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.InputStream
import java.io.OutputStream
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private class AttachingCluster(private val pods: FakeSandboxCluster = FakeSandboxCluster()) :
    SandboxCluster by pods, SandboxActions {
    val attached = mutableListOf<String>()
    var closed = false
    var usedAt: Instant? = null
    var forgets = false
    var broken: ActorFault? = null

    override fun fault(id: String) = broken

    override fun suspend(id: String) = Unit

    override fun resume(id: String) = Unit

    override fun run(id: String, command: String) = CommandResult("", "", 0)

    override fun remember(record: SandboxRecord) {
        check(!forgets) { "the record is not stored" }
        usedAt = record.lastActiveAt
    }

    override fun terminal(id: String, name: String, key: String, rows: Int, cols: Int, person: Boolean): SandboxTerminal {
        attached += id
        return object : SandboxTerminal {
            override val accept = "accepted"
            override val fromSandbox: InputStream = InputStream.nullInputStream()
            override val toSandbox: OutputStream = OutputStream.nullOutputStream()

            override fun close() {
                closed = true
            }
        }
    }
}

class SandboxTerminalTest {
    private var now = Instant.parse("2026-12-23T08:00:00Z")
    private val clock = object : Clock() {
        override fun instant(): Instant = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId): Clock = this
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
    private val cluster = AttachingCluster()
    private val service = SandboxService(
        cluster, settings, clock,
        object : SandboxIds {
            override fun next(): String = "7"
        },
        FakeArchivePort(),
    )

    private fun started(signIn: Boolean = false) =
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = signIn)).id

    private fun open(id: String) = service.openTerminal(id, "main", "socket-key", 24, 80)

    @Test
    fun `the holder opens a terminal, and the opening is work of the agent sandbox`() {
        val id = started()
        now = now.plusSeconds(600)

        assertEquals("accepted", open(id).accept)

        assertEquals(listOf(id), cluster.attached)
        assertEquals(now, cluster.usedAt)
    }

    @Test
    fun `no terminal opens in a marked agent sandbox`() {
        val id = started(signIn = true)

        assertThrows(SandboxMarked::class.java) { open(id) }

        assertEquals(emptyList<String>(), cluster.attached)
    }

    @Test
    fun `a marked agent sandbox that does not run opens no terminal, and says what to do`() {
        val id = started(signIn = true)
        cluster.broken = ActorFault.SUSPENDED

        val refused = assertThrows(SandboxActionUnavailable::class.java) { open(id) }

        assertTrue(refused.message.orEmpty().endsWith("then start a new one with a new key."), refused.message)
        assertEquals(emptyList<String>(), cluster.attached)
    }

    @Test
    fun `no terminal opens in an agent sandbox that no caller holds`() {
        val id = started()
        service.stop(id)

        assertThrows(SandboxNotHeld::class.java) { open(id) }

        assertEquals(emptyList<String>(), cluster.attached)
    }

    @Test
    fun `a terminal whose time of use is not stored is closed again`() {
        val id = started()
        cluster.forgets = true

        assertThrows(IllegalStateException::class.java) { open(id) }

        assertEquals(true, cluster.closed)
    }
}
