package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxClusterFilesTest {
    private val now = Instant.parse("2026-12-28T08:00:00Z")
    private val spec = SandboxSpec("sbx-1", "factory", "a6", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 4))
    private val files = SandboxFiles("Title\n\nBody", "Do the brief.", "")

    @Test
    fun `a cluster that cannot write files refuses a start with work and creates no agent sandbox`() {
        val cluster = FakeSandboxCluster()

        assertThrows(SandboxActionUnavailable::class.java) { cluster.create(spec, "session-1", now, files) }

        assertTrue(cluster.list("factory").isEmpty())
    }

    @Test
    fun `a cluster that cannot write files still starts an agent sandbox with no work`() {
        val cluster = FakeSandboxCluster()

        cluster.create(spec, "session-1", now, null)

        assertEquals(1, cluster.list("factory").size)
    }
}
