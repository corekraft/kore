package dev.kore.agentruntime.access

import dev.kore.agentruntime.sandbox.SandboxLinks
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxView
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class VisibilityTest {
    private fun view(
        id: String,
        suborg: String = "factory",
        holder: String? = "session-other",
        state: SandboxState = SandboxState.HELD,
    ) = SandboxView(
        id = id,
        suborg = suborg,
        lane = "lane-of-$id",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = holder,
        state = state,
        size = SandboxSize("standard", 2, 2),
        startedAt = Instant.parse("2026-12-21T08:00:00Z"),
        links = SandboxLinks(telemetry = "https://telemetry.example/$id", transcript = "https://transcripts.example/$id"),
    )

    private fun caller(id: String = "session-1", suborg: String = "factory", steers: Set<String> = emptySet()) =
        Caller(id = id, suborg = suborg, steers = steers)

    @Test
    fun `the holder sees its own agent sandbox`() {
        val own = view("sbx-1", holder = "session-1")

        assertTrue(Visibility.canSee(caller(), own))
        assertSame(own, Visibility.require(caller(), own))
        assertFalse(Visibility.canSee(caller(id = "session-2"), own))
    }

    @Test
    fun `a steer grant that names the id lets a caller see that agent sandbox`() {
        val steered = view("sbx-2")
        val other = view("sbx-3")
        val lead = caller(id = "lead-1", steers = setOf("sbx-2"))

        assertTrue(Visibility.canSee(lead, steered))
        assertSame(steered, Visibility.require(lead, steered))
        assertFalse(Visibility.canSee(lead, other))
    }

    @Test
    fun `a caller with no grant for an agent sandbox gets the same answer as for an unknown id`() {
        val hidden = view("sbx-4", holder = "session-secret")

        val hiddenRefusal = assertThrows(SandboxNotFound::class.java) { Visibility.require(caller(), hidden) }
        val unknownRefusal = SandboxNotFound("sbx-4")

        assertEquals(unknownRefusal.message, hiddenRefusal.message)
        assertFalse(hiddenRefusal.message.orEmpty().contains("session-secret"))
        assertFalse(hiddenRefusal.message.orEmpty().contains("lane-of-sbx-4"))
        assertFalse(Visibility.canSee(caller(), hidden))
    }

    @Test
    fun `a caller never sees an agent sandbox of another suborg, even with a steer grant`() {
        val foreign = view("sbx-5", suborg = "other-suborg", holder = "session-1")
        val lead = caller(steers = setOf("sbx-5"))

        assertFalse(Visibility.canSee(lead, foreign))
        assertFalse(Visibility.canSee(caller(id = "lead-1", steers = setOf("sbx-5")), view("sbx-5", suborg = "other-suborg")))
        assertThrows(SandboxNotFound::class.java) { Visibility.require(lead, foreign) }
        assertEquals(emptyList<SandboxView>(), Visibility.filter(lead, listOf(foreign)))
    }

    @Test
    fun `filter keeps only the visible entries of a list`() {
        val own = view("sbx-6", holder = "session-1")
        val steered = view("sbx-7")
        val hidden = view("sbx-8")
        val warm = view("sbx-9", holder = null, state = SandboxState.WARM)
        val foreign = view("sbx-10", suborg = "other-suborg", holder = "session-1")
        val views = listOf(hidden, own, warm, steered, foreign)

        val seen = Visibility.filter(caller(steers = setOf("sbx-7", "sbx-9")), views)

        assertEquals(listOf(own, warm, steered), seen)
        assertEquals(emptyList<SandboxView>(), Visibility.filter(caller(id = "nobody"), views))
        assertEquals(emptyList<SandboxView>(), Visibility.filter(caller(), emptyList()))
    }
}
