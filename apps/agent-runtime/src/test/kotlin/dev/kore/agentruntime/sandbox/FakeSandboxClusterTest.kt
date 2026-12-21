package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class FakeSandboxClusterTest {
    private val standard = SandboxSize("standard", 2, 4)
    private val startedAt = Instant.parse("2026-12-21T08:00:00Z")

    private fun spec(id: String, suborg: String) =
        SandboxSpec(id, suborg, "agent-runtime-a4", "agent-runtime", "sandboxes", standard)

    @Test
    fun `create stores the record and find gives it back`() {
        val cluster = FakeSandboxCluster()

        val created = cluster.create(spec("sbx-1", "corekraft"), "session-1", startedAt)

        assertEquals(SandboxState.HELD, created.state)
        assertEquals("session-1", created.holder)
        assertEquals(startedAt, created.startedAt)
        assertEquals(startedAt, created.lastActiveAt)
        assertEquals(created, cluster.find("sbx-1"))
        assertNull(cluster.find("sbx-2"))
    }

    @Test
    fun `list gives only the records of one suborg`() {
        val cluster = FakeSandboxCluster()
        cluster.create(spec("sbx-1", "corekraft"), "session-1", startedAt)
        cluster.create(spec("sbx-2", "other"), "session-2", startedAt)
        cluster.create(spec("sbx-3", "corekraft"), null, startedAt)

        val listed = cluster.list("corekraft")

        assertEquals(listOf("sbx-1", "sbx-3"), listed.map { it.spec.id }.sorted())
        assertEquals(emptyList<SandboxRecord>(), cluster.list("nobody"))
    }

    @Test
    fun `setState changes the state and the holder, and delete removes the record`() {
        val cluster = FakeSandboxCluster()
        cluster.create(spec("sbx-1", "corekraft"), null, startedAt)

        val claimed = cluster.setState("sbx-1", SandboxState.HELD, "session-9")

        assertEquals(SandboxState.HELD, claimed.state)
        assertEquals("session-9", claimed.holder)
        assertEquals(claimed, cluster.find("sbx-1"))

        cluster.delete("sbx-1")

        assertNull(cluster.find("sbx-1"))
        val refusal = assertThrows(SandboxNotFound::class.java) {
            cluster.setState("sbx-1", SandboxState.GONE, null)
        }
        assertEquals(
            "No agent sandbox with id sbx-1. List the agent sandboxes of the suborg with list to see the ids.",
            refusal.message,
        )
    }
}
