package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private class HandClock(private val start: Instant = Instant.parse("2026-12-23T08:00:00Z")) : Clock() {
    private var now = start

    fun atHour(hours: Long, minutes: Long = 0) {
        now = start.plus(Duration.ofHours(hours).plusMinutes(minutes))
    }

    override fun instant(): Instant = now
    override fun getZone(): ZoneId = ZoneOffset.UTC
    override fun withZone(zone: ZoneId): Clock = this
}

private class LoggedCluster(
    private val inner: FakeSandboxCluster,
    private val done: MutableList<String>,
) : SandboxCluster by inner {
    override fun delete(id: String) {
        done += "delete $id"
        inner.delete(id)
    }
}

class SignInEndRulesTest {
    private val clock = HandClock()
    private val done = mutableListOf<String>()
    private var signedIn = true
    private var signOutFails = false
    private var promptOpen = false

    private val signIns = object : SignInPort {
        override fun hasSignedIn(id: String): Boolean = signedIn

        override fun signOut(id: String) {
            done += "sign out $id"
            check(!signOutFails) { "no answer" }
        }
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

    private fun service(cluster: SandboxCluster = LoggedCluster(FakeSandboxCluster(), done)): SandboxService {
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }
        return SandboxService(cluster, settings, clock, ids, confirming, signIns = signIns, prompts = { promptOpen })
    }

    private fun SandboxService.started(signIn: Boolean = true) =
        start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = signIn)).id

    private fun SandboxService.stateAt(hours: Long, minutes: Long = 0): SandboxState {
        clock.atHour(hours, minutes)
        ExpirySweeper(this, settings, clock).sweep()
        return list("factory").singleOrNull()?.state ?: SandboxState.GONE
    }

    private fun SandboxService.listed() = list("factory").single()

    @Test
    fun `a marked agent sandbox ends after 24 hours with no work`() {
        val service = service()
        val id = service.started()
        clock.atHour(20)
        service.touch(id)

        assertEquals(SandboxState.HELD, service.stateAt(43, 59))
        assertEquals(SandboxState.GONE, service.stateAt(44))
    }

    @Test
    fun `a marked agent sandbox ends 7 days after its start, also with work`() {
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }

        assertEquals(SandboxState.HELD, service.stateAt(167, 59))
        assertEquals(SandboxState.GONE, service.stateAt(168))
    }

    @Test
    fun `an agent sandbox that waits for its first sign-in ends after 24 hours, also with work`() {
        signedIn = false
        val service = service()
        val id = service.started()
        clock.atHour(20)
        service.touch(id)

        assertEquals(SandboxState.HELD, service.stateAt(23, 59))
        assertEquals(SandboxState.GONE, service.stateAt(24))
    }

    @Test
    fun `the list warns 2 hours before the end for no work`() {
        val service = service()
        service.started()

        clock.atHour(21, 59)
        assertNull(service.listed().endWarning)
        clock.atHour(22)

        val warning = service.listed().endWarning.orEmpty()
        assertTrue("ends at 2026-12-24T08:00:00Z with no work" in warning, warning)
    }

    @Test
    fun `the list warns 2 hours before the end with no sign-in, also with work`() {
        signedIn = false
        val service = service()
        val id = service.started()
        clock.atHour(20)
        service.touch(id)

        clock.atHour(21, 59)
        assertNull(service.listed().endWarning)
        clock.atHour(22)

        assertEquals("ends at 2026-12-24T08:00:00Z with no sign-in; sign in before then", service.listed().endWarning)
    }

    @Test
    fun `the list warns 2 hours before the last end, and the lane takes no new ticket`() {
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }

        clock.atHour(165, 59)
        assertEquals(true, service.listed().takesNewTickets)
        assertNull(service.listed().endWarning)
        clock.atHour(166)

        assertEquals(false, service.listed().takesNewTickets)
        val warning = service.listed().endWarning.orEmpty()
        assertTrue("ends at 2026-12-30T08:00:00Z, its last end" in warning, warning)
    }

    @Test
    fun `the list warns of the end for no work, also when the last end is near`() {
        val service = service()
        val id = service.started()
        ((20L..140L step 20) + 143L).forEach {
            clock.atHour(it)
            service.touch(id)
        }

        clock.atHour(166)

        val warning = service.listed().endWarning.orEmpty()
        assertEquals("ends at 2026-12-30T07:00:00Z with no work; a command in it is work", warning)
        assertEquals(false, service.listed().takesNewTickets)
    }

    @Test
    fun `the warning before an end with no work says that a prompt is open`() {
        promptOpen = true
        val service = service()
        service.started()

        clock.atHour(21, 59)
        assertNull(service.listed().endWarning)
        clock.atHour(22)

        assertEquals(
            "a prompt is open; ends at 2026-12-24T08:00:00Z with no work; a command in it is work",
            service.listed().endWarning,
        )
    }

    @Test
    fun `an open prompt does not move the last end of 7 days`() {
        promptOpen = true
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }

        clock.atHour(166)

        val warning = service.listed().endWarning.orEmpty()
        assertTrue(warning.startsWith("a prompt is open; ends at 2026-12-30T08:00:00Z, its last end"), warning)
        assertEquals(SandboxState.GONE, service.stateAt(168))
    }

    @Test
    fun `a stop at any time signs out before the delete, and so does an expiry`() {
        val service = service()
        service.stop(service.started())
        assertEquals(listOf("sign out 7", "delete 7"), done)
        done.clear()
        val expiring = service()
        expiring.started()

        expiring.stateAt(24)

        assertEquals(listOf("sign out 7", "delete 7"), done)
    }

    @Test
    fun `a sign-out that fails does not keep the agent sandbox and its credential`() {
        signOutFails = true
        val service = service()

        service.stop(service.started())

        assertEquals(listOf("sign out 7", "delete 7"), done)
    }

    @Test
    fun `an agent sandbox with no mark keeps the 2 hour idle end, with no sign-out and no warning`() {
        val service = service()
        service.started(signIn = false)
        assertNull(service.listed().endWarning)
        assertEquals(true, service.listed().takesNewTickets)

        assertEquals(SandboxState.HELD, service.stateAt(1, 59))
        assertEquals(SandboxState.GONE, service.stateAt(2))

        assertEquals(listOf("delete 7"), done)
    }
}
