package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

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
    private val deleteFails: () -> Boolean = { false },
) : SandboxCluster by inner {
    override fun delete(id: String) {
        done += "delete $id"
        check(!deleteFails()) { "no delete" }
        inner.delete(id)
    }
}

private class StopsAfterDelete(private val inner: FakeSandboxCluster) : SandboxCluster by inner {
    override fun delete(id: String) {
        inner.delete(id)
        throw Error("the service stops here")
    }
}

@ExtendWith(OutputCaptureExtension::class)
class SignInEndRulesTest {
    private val clock = HandClock()
    private val done = mutableListOf<String>()
    private var signedIn = true
    private var signOutFails = false
    private var stopsInSignOut = false
    private var archives = true
    private var deleteFails = false
    private var stored = MemoryHistory()
    private var promptOpen = false

    private val signIns = object : SignInPort {
        override fun hasSignedIn(id: String): Boolean = signedIn

        override fun signOut(id: String) {
            done += "sign out $id"
            if (stopsInSignOut) {
                signedIn = false
                throw Error("the service stops here")
            }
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

    private fun service(cluster: SandboxCluster = LoggedCluster(FakeSandboxCluster(), done) { deleteFails }): SandboxService {
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val archive = ArchivePort {
            done += "archive ${it.spec.id}"
            if (archives) ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b")
            else ArchiveResult.Failed("no answer")
        }
        val history = ServiceHistory(stored)
        return SandboxService(cluster, settings, clock, ids, archive, signIns = signIns, history = history, prompts = { promptOpen })
    }

    private fun SandboxService.told() = notices("factory").map { it.message }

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
        assertEquals(listOf("sign out 7", "archive 7", "delete 7"), done)
        done.clear()
        val expiring = service()
        expiring.started()

        expiring.stateAt(24)

        assertEquals(listOf("sign out 7", "archive 7", "delete 7"), done)
    }

    @Test
    fun `a sign-out that fails does not keep the agent sandbox and its credential`() {
        signOutFails = true
        val service = service()

        service.stop(service.started())

        assertEquals(listOf("sign out 7", "archive 7", "delete 7"), done)
    }

    @Test
    fun `with no sign-out adapter the log says how to fix it`(output: CapturedOutput) {
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }
        val service = SandboxService(FakeSandboxCluster(), settings, clock, ids, confirming)

        service.stop(service.started())

        val fix = "No sign-out adapter is set. Ask the owner of agent-runtime to set one."
        assertTrue(fix in output.out, output.out)
    }

    @Test
    fun `a restart keeps each notice, and tells it one time`() {
        signOutFails = true
        archives = false
        val cluster = FakeSandboxCluster()
        val first = service(cluster)
        val id = first.started()
        assertThrows(ArchiveNotConfirmed::class.java) { first.stop(id) }
        val told = first.told()

        val second = service(cluster)
        assertEquals(told, second.told())
        assertThrows(ArchiveNotConfirmed::class.java) { second.stop(id) }

        assertEquals(told, second.told())
        assertEquals(1, told.size)
    }

    @Test
    fun `an ended marked agent sandbox is listed with the result of its sign-out, also after a restart`() {
        signOutFails = true
        val cluster = FakeSandboxCluster()
        val first = service(cluster)
        val id = first.started()
        clock.atHour(1)

        first.stop(id)

        val ended = EndedSandbox(id, "factory", "session-1", "a6", clock.instant(), signedOut = false)
        assertEquals(listOf(ended), service(cluster).ended("factory"))
    }

    @Test
    fun `an ended agent sandbox with no mark is not listed as ended`() {
        val service = service()

        service.stop(service.started(signIn = false))

        assertEquals(emptyList<EndedSandbox>(), service.ended("factory"))
    }

    @Test
    fun `after a restart the last end still has the archive from the warning`() {
        val cluster = FakeSandboxCluster()
        val first = service(cluster)
        val id = first.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            first.touch(id)
        }
        first.stateAt(166)
        archives = false
        val second = service(cluster)

        second.stateAt(168)

        assertEquals(
            "The agent sandbox $id is deleted at its last end. Only its archive from before that end is confirmed.",
            second.told().last(),
        )
    }

    @Test
    fun `a marked agent sandbox shows its last possible end, date and time, and the act`() {
        val service = service()
        service.started()

        val end = clock.instant().plusSeconds(168 * 3600)

        assertEquals("End its session in the account settings by $end in each case.", service.listed().signInEnd)
    }

    @Test
    fun `an agent sandbox with no mark shows no such end`() {
        val service = service()
        service.started(signIn = false)

        assertNull(service.listed().signInEnd)
    }

    @Test
    fun `a stop of the service after the delete loses no ended entry and no notice of the missing archive`() {
        archives = false
        val inner = FakeSandboxCluster()
        val first = service(StopsAfterDelete(inner))
        val id = first.started()
        assertThrows(Error::class.java) { first.stateAt(168) }
        val second = service(inner)

        ExpirySweeper(second, settings, clock).sweep()

        val missing = "The agent sandbox $id is deleted at its last end with no archive."
        assertEquals(listOf(missing), second.told().filter { "deleted" in it })
        assertEquals(listOf(id), second.ended("factory").map { it.id })
    }

    @Test
    fun `a stop of the service during the sign-out still tells the owner to end the session`() {
        stopsInSignOut = true
        val cluster = FakeSandboxCluster()
        val first = service(cluster)
        val id = first.started()
        assertThrows(Error::class.java) { first.stop(id) }
        stopsInSignOut = false
        val second = service(cluster)

        second.stop(id)

        assertEquals(
            listOf("The agent sandbox $id ends and is signed out. End its session in the account settings."),
            second.told(),
        )
    }

    @Test
    fun `after a restart a late repeat of an ended start makes no new agent sandbox`() {
        val cluster = FakeSandboxCluster()
        val request = SandboxRequest(
            "factory", "a6", "agent-runtime", "trial", "session-1", false, requestKey = "key-a", signIn = true,
        )
        val first = service(cluster)
        first.stop(first.start(request).id)

        val refused = assertThrows(StartEnded::class.java) { service(cluster).start(request) }

        assertTrue("send a new Idempotency-Key" in refused.message.orEmpty(), refused.message)
        assertEquals(emptyList<SandboxView>(), service(cluster).list("factory"))
    }

    @Test
    fun `a late repeat that arrives before the next sweep finishes the end makes no new agent sandbox`() {
        val inner = FakeSandboxCluster()
        val request = SandboxRequest(
            "factory", "a6", "agent-runtime", "trial", "session-1", false, requestKey = "key-a", signIn = true,
        )
        val first = service(StopsAfterDelete(inner))
        val id = first.start(request).id
        assertThrows(Error::class.java) { first.stop(id) }

        assertThrows(StartEnded::class.java) { service(inner).start(request) }

        assertEquals(emptyList<SandboxView>(), service(inner).list("factory"))
    }

    @Test
    fun `with a damaged history, no marked agent sandbox starts, and one with no mark does`() {
        val damaged = object : HistoryStore by MemoryHistory() {
            override fun damaged(): String = "The history is damaged. Restore it."
        }
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val history = ServiceHistory(damaged)
        val service = SandboxService(FakeSandboxCluster(), settings, clock, ids, history = history)

        val refused = assertThrows(SandboxActionFailed::class.java) { service.started() }

        assertEquals("blocked: The history is damaged. Restore it.", refused.message)
        service.started(signIn = false)
    }

    @Test
    fun `an agent sandbox with no mark keeps the 2 hour idle end, with no sign-out and no warning`() {
        val service = service()
        service.started(signIn = false)
        assertNull(service.listed().endWarning)
        assertEquals(true, service.listed().takesNewTickets)

        assertEquals(SandboxState.HELD, service.stateAt(1, 59))
        assertEquals(SandboxState.GONE, service.stateAt(2))

        assertEquals(listOf("archive 7", "delete 7"), done)
        assertEquals(emptyList<String>(), service.told())
    }

    @Test
    fun `each end of a signed-in agent sandbox tells the owner to end the session`() {
        val service = service()

        service.stop(service.started())

        assertEquals(
            listOf("The agent sandbox 7 ends and is signed out. End its session in the account settings."),
            service.told(),
        )
    }

    @Test
    fun `each owner notice writes one log line with no text of an adapter, so a restart leaves a record`(
        output: CapturedOutput,
    ) {
        signOutFails = true
        val service = service()

        service.stop(service.started())

        val line = "The sign-out of the agent sandbox 7 failed. End its session in the account settings now."
        assertEquals(1, output.out.lines().count { line in it })
        assertTrue("The sign-out of the agent sandbox 7 failed: IllegalStateException" in output.out, output.out)
        assertTrue("no answer" !in output.out, output.out)
    }

    @Test
    fun `a failed sign-out tells the owner at once, also before the archive is confirmed`() {
        signOutFails = true
        archives = false
        val service = service()
        val id = service.started()

        assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

        assertEquals(
            listOf("The sign-out of the agent sandbox 7 failed. End its session in the account settings now."),
            service.told(),
        )
    }

    @Test
    fun `with no confirmed archive it stays signed out, takes no work, and the archive is tried again`() {
        archives = false
        val service = service()
        val id = service.started()

        assertEquals(SandboxState.ARCHIVING, service.stateAt(24))
        assertThrows(SandboxNotHeld::class.java) { service.runCommand(id, "id") }
        assertEquals(SandboxState.ARCHIVING, service.stateAt(25))

        assertEquals(listOf("sign out 7", "archive 7", "archive 7"), done)
    }

    @Test
    fun `at the 7 day limit it is deleted with no archive, and the owner is told, with each sign-out result`() {
        listOf(false, true).forEach { fails ->
            signOutFails = fails
            archives = false
            done.clear()
            stored = MemoryHistory()
            clock.atHour(0)
            val service = service()
            service.started()
            assertEquals(SandboxState.ARCHIVING, service.stateAt(24))
            assertEquals(SandboxState.ARCHIVING, service.stateAt(167, 59))

            assertEquals(SandboxState.GONE, service.stateAt(168))

            assertEquals("delete 7", done.last())
            val missing = "The agent sandbox 7 is deleted at its last end with no archive."
            assertEquals(missing, service.told().last())
        }
    }

    @Test
    fun `a sign-out that fails is tried again until it succeeds, and the owner is told of the failure once`() {
        signOutFails = true
        archives = false
        val service = service()
        service.started()
        service.stateAt(24)
        service.stateAt(25)
        signOutFails = false

        service.stateAt(26)
        service.stateAt(27)

        assertEquals(3, done.count { it == "sign out 7" })
        assertEquals(
            listOf(
                "The sign-out of the agent sandbox 7 failed. End its session in the account settings now.",
                "The agent sandbox 7 ends and is signed out. End its session in the account settings.",
            ),
            service.told(),
        )
    }

    @Test
    fun `the owner is told of a delete with no archive only after the delete`() {
        archives = false
        val service = service()
        service.started()
        service.stateAt(24)
        deleteFails = true
        assertEquals(SandboxState.ARCHIVING, service.stateAt(168))
        assertTrue(service.told().none { "no archive" in it }, service.told().toString())
        deleteFails = false

        service.stateAt(169)

        assertEquals(1, service.told().count { "no archive" in it })
    }

    @Test
    fun `an archive confirmed at the warning counts when the archive at the last end fails`(output: CapturedOutput) {
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }
        service.stateAt(166)
        archives = false

        assertEquals(SandboxState.GONE, service.stateAt(168))

        assertEquals(
            "The agent sandbox 7 is deleted at its last end. Only its archive from before that end is confirmed.",
            service.told().last(),
        )
    }

    @Test
    fun `an archive at the warning that is not confirmed is logged with its reason`(output: CapturedOutput) {
        archives = false
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }

        service.stateAt(166)

        val line = "The archive at the warning of the agent sandbox 7 is not confirmed: no answer"
        assertTrue(line in output.out, output.out)
    }

    @Test
    fun `the archive starts at the warning before the last end, and again at that end`() {
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }
        service.stateAt(165, 59)
        assertEquals(emptyList<String>(), done)

        service.stateAt(166)
        service.stateAt(167)
        assertEquals(listOf("archive 7"), done)
        service.stateAt(168)

        assertEquals(listOf("archive 7", "sign out 7", "archive 7", "delete 7"), done)
    }
}
