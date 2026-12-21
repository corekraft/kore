package dev.kore.agentruntime.sandbox

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SandboxTransitionsTest {
    @Test
    fun `a warm agent sandbox moves to held when a session claims it`() {
        assertEquals(SandboxState.HELD, SandboxTransitions.next(SandboxState.WARM, SandboxEvent.CLAIM))
    }

    @Test
    fun `a held agent sandbox moves to archiving`() {
        assertEquals(SandboxState.ARCHIVING, SandboxTransitions.next(SandboxState.HELD, SandboxEvent.BEGIN_ARCHIVE))
    }

    @Test
    fun `an archiving agent sandbox moves to gone only when its archive is confirmed`() {
        assertEquals(SandboxState.GONE, SandboxTransitions.next(SandboxState.ARCHIVING, SandboxEvent.ARCHIVE_CONFIRMED))
        assertThrows(IllegalTransition::class.java) {
            SandboxTransitions.next(SandboxState.ARCHIVING, SandboxEvent.CLAIM)
        }
        assertEquals(
            SandboxState.ARCHIVING,
            SandboxTransitions.next(SandboxState.WARM, SandboxEvent.BEGIN_ARCHIVE),
        )
    }

    @Test
    fun `a held agent sandbox cannot move to gone, the refusal reads cannot move from HELD to GONE, HELD accepts BEGIN_ARCHIVE`() {
        val refusal = assertThrows(IllegalTransition::class.java) {
            SandboxTransitions.next(SandboxState.HELD, SandboxEvent.ARCHIVE_CONFIRMED)
        }
        assertEquals("cannot move from HELD to GONE; HELD accepts: BEGIN_ARCHIVE", refusal.message)
    }

    @Test
    fun `a gone agent sandbox stays gone, ARCHIVE_CONFIRMED gives gone again, and every other event is refused, so no agent sandbox runs again`() {
        assertEquals(SandboxState.GONE, SandboxTransitions.next(SandboxState.GONE, SandboxEvent.ARCHIVE_CONFIRMED))
        val refusals = listOf(SandboxEvent.CLAIM, SandboxEvent.BEGIN_ARCHIVE).associateWith { event ->
            assertThrows(IllegalTransition::class.java) {
                SandboxTransitions.next(SandboxState.GONE, event)
            }.message
        }
        assertEquals(
            mapOf(
                SandboxEvent.CLAIM to "cannot move from GONE to HELD; GONE accepts: ARCHIVE_CONFIRMED",
                SandboxEvent.BEGIN_ARCHIVE to "cannot move from GONE to ARCHIVING; GONE accepts: ARCHIVE_CONFIRMED",
            ),
            refusals,
        )
    }

    @Test
    fun `BEGIN_ARCHIVE on an archiving agent sandbox gives archiving again, so a retry is safe`() {
        assertEquals(
            SandboxState.ARCHIVING,
            SandboxTransitions.next(SandboxState.ARCHIVING, SandboxEvent.BEGIN_ARCHIVE),
        )
    }

    @Test
    fun `the refusal lists every event that the current state accepts, warm accepts CLAIM and BEGIN_ARCHIVE, a gone agent sandbox accepts ARCHIVE_CONFIRMED`() {
        val warm = assertThrows(IllegalTransition::class.java) {
            SandboxTransitions.next(SandboxState.WARM, SandboxEvent.ARCHIVE_CONFIRMED)
        }
        assertEquals("cannot move from WARM to GONE; WARM accepts: CLAIM, BEGIN_ARCHIVE", warm.message)
        val archiving = assertThrows(IllegalTransition::class.java) {
            SandboxTransitions.next(SandboxState.ARCHIVING, SandboxEvent.CLAIM)
        }
        assertEquals(
            "cannot move from ARCHIVING to HELD; ARCHIVING accepts: BEGIN_ARCHIVE, ARCHIVE_CONFIRMED",
            archiving.message,
        )
        val gone = assertThrows(IllegalTransition::class.java) {
            SandboxTransitions.next(SandboxState.GONE, SandboxEvent.CLAIM)
        }
        assertEquals("cannot move from GONE to HELD; GONE accepts: ARCHIVE_CONFIRMED", gone.message)
    }
}
