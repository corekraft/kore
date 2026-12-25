package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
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
        if (deleteFails()) throw SandboxActionFailed("no delete")
        inner.delete(id)
    }
}

private class StopsAfterDelete(private val inner: FakeSandboxCluster) : SandboxCluster by inner {
    override fun delete(id: String) {
        inner.delete(id)
        throw Error("the service stops here")
    }
}

private class LosesActors(private val inner: FakeSandboxCluster) : SandboxCluster by inner {
    val gone = mutableSetOf<String>()

    override fun list(suborg: String) = inner.list(suborg).filter { it.spec.id !in gone }

    override fun find(id: String) = inner.find(id)?.takeIf { id !in gone }

    override fun lost(suborg: String) = inner.list(suborg).filter { it.spec.id in gone }
}

private class LosesDeleteAnswer(private val inner: FakeSandboxCluster) : SandboxCluster by inner {
    override fun delete(id: String) {
        val there = inner.find(id) != null
        inner.delete(id)
        if (there) throw SandboxActionFailed("no answer")
    }
}

private class CutOffBeforeKey(private val inner: FakeSandboxCluster) : SandboxCluster by inner {
    var cutsOff = true

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
        if (!cutsOff) return inner.create(spec, holder, startedAt)
        inner.create(spec.copy(requestKey = null), holder, startedAt)
        throw Error("the service stops here")
    }
}

private class FaultingCluster(private val inner: SandboxCluster = FakeSandboxCluster()) :
    SandboxCluster by inner, SandboxActions {
    var fault: ActorFault? = null
    var deleteFails = false
    var lostFails = false
    var storeFails = false
    var storeFailsAfterRun = false
    var brokenSuborg: String? = null

    override fun fault(id: String) = fault
    override fun suborgs(): Set<String> = setOfNotNull(brokenSuborg)

    override fun list(suborg: String): List<SandboxRecord> {
        check(suborg != brokenSuborg) { "the list of $suborg is broken" }
        return inner.list(suborg)
    }

    override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord {
        if (storeFails) throw noAnswer()
        return inner.setState(id, state, holder)
    }
    override fun suspend(id: String) = Unit
    override fun resume(id: String) = Unit
    override fun run(id: String, command: String): CommandResult {
        if (storeFailsAfterRun) storeFails = true
        return CommandResult("", "", 0)
    }

    override fun lost(suborg: String): List<SandboxRecord> {
        check(!lostFails) { "the list of actors is broken" }
        return inner.lost(suborg)
    }

    override fun delete(id: String) {
        if (deleteFails) throw noAnswer()
        inner.delete(id)
    }

    override fun remember(record: SandboxRecord) {
        if (storeFails && inner.find(record.spec.id) != null) throw noAnswer()
        inner.remember(record)
    }

    private fun noAnswer() = SandboxActionFailed("no answer: made-up-value", withoutOutput = "no answer")
}

private class OpenAdmission : AdmissionPort {
    val released = mutableListOf<String>()

    override fun admit(request: AdmissionRequest): Admission = Admission.Start

    override fun release(sandboxId: String) {
        released += sandboxId
    }
}

@ExtendWith(OutputCaptureExtension::class)
class SignInEndRulesTest {
    private val clock = HandClock()
    private val done = mutableListOf<String>()
    private var signedIn = true
    private var signOutFails = false
    private var signOutDefect = false
    private var signInDefect = false
    private var stopsInSignOut = false
    private var archives = true
    private var deleteFails = false
    private var signInUnknown = false
    private var stored = MemoryHistory()

    private val signIns = object : SignInPort {
        override fun hasSignedIn(id: String): Boolean {
            check(!signInDefect) { "no answer" }
            if (signInUnknown) throw SandboxSignInFailed("no answer")
            return signedIn
        }

        override fun signOut(id: String): Boolean {
            done += "sign out $id"
            if (stopsInSignOut) {
                signedIn = false
                throw Error("the service stops here")
            }
            check(!signOutDefect) { "no answer" }
            if (signOutFails) throw SandboxSignInFailed("no answer")
            return signedIn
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

    private fun service(
        cluster: SandboxCluster = LoggedCluster(FakeSandboxCluster(), done) { deleteFails },
        admission: AdmissionPort? = null,
        noArchive: Boolean = false,
    ): SandboxService {
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val archive = ArchivePort {
            done += "archive ${it.spec.id}"
            if (archives) ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b")
            else ArchiveResult.Failed("no answer")
        }
        val history = ServiceHistory(stored)
        return SandboxService(
            cluster, settings, clock, ids, if (noArchive) NoArchiveAdapter else archive,
            admission = admission, signIns = signIns, history = history,
        )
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
    fun `no marked agent sandbox starts in a cluster that keeps no records, and the refusal asks the owner`() {
        val inner = FakeSandboxCluster()
        val forgets = object : SandboxCluster by inner {
            override val keepsRecords = false
        }

        val refused = assertThrows(SandboxActionUnavailable::class.java) { service(forgets).started() }

        assertEquals(
            "blocked: this service cannot start an agent sandbox that is marked for sign-in, because it does " +
                "not keep records through a restart; ask the owner of agent-runtime to run it on Agent Substrate, " +
                "or start with signIn false",
            refused.message,
        )
        assertEquals(emptyList<SandboxRecord>(), inner.list("factory"))
    }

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
        assertEquals("ends at 2026-12-24T08:00:00Z with no work; an opening of its terminal is work", warning)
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
        assertEquals("ends at 2026-12-30T07:00:00Z with no work; an opening of its terminal is work", warning)
        assertEquals(false, service.listed().takesNewTickets)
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

        val fix = "No sign-out adapter is set. Set a SignInPort bean; until then, end the session"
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

        val missing = "The agent sandbox $id is deleted at its last end with no archive. " +
            "End its session in the account settings."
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
            listOf(
                "The service could not sign out the agent sandbox $id. End its session in the account settings now.",
                "The agent sandbox $id is deleted, because it was stopped. End its session in the account settings.",
            ),
            second.told(),
        )
        assertEquals(listOf(false), second.ended("factory").map { it.signedOut })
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

        assertTrue("start a new one with a new key" in refused.message.orEmpty(), refused.message)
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

    private val keyed = SandboxRequest(
        "factory", "a6", "agent-runtime", "trial", "session-1", false, requestKey = "key-a", signIn = true,
    )

    @Test
    fun `a repeat of a marked start whose actor is gone makes no new one before the sweep ends it`() {
        val cluster = LosesActors(FakeSandboxCluster())
        val service = service(cluster)
        cluster.gone += service.start(keyed).id

        assertThrows(StartEnded::class.java) { service.start(keyed) }
    }

    @Test
    fun `a repeat of a cut-off marked start that was stopped makes no new agent sandbox`() {
        val cluster = CutOffBeforeKey(FakeSandboxCluster())
        val service = service(cluster, OpenAdmission())
        assertThrows(Error::class.java) { service.start(keyed) }
        cluster.cutsOff = false
        service.stop(service.list("factory").single().id)

        assertThrows(StartEnded::class.java) { service.start(keyed) }

        assertEquals(emptyList<SandboxView>(), service.list("factory"))
    }

    @Test
    fun `an end whose delete lost its answer is finished by the sweep, and frees its place`() {
        val admission = OpenAdmission()
        val service = service(LosesDeleteAnswer(FakeSandboxCluster()), admission)
        val id = service.started()
        assertThrows(SandboxActionFailed::class.java) { service.stop(id) }

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(listOf(id), admission.released)
        assertEquals(SandboxState.GONE, service.stop(id).state)
    }

    @Test
    fun `a marked agent sandbox is signed out also when the service cannot tell if a sign-in was made`() {
        val service = service()
        val id = service.started()
        signInUnknown = true

        service.stop(id)

        assertTrue("sign out $id" in done, done.toString())
    }

    private fun suspendedWithNoDelete(cluster: FaultingCluster, service: SandboxService): String {
        val id = service.started()
        cluster.fault = ActorFault.SUSPENDED
        cluster.deleteFails = true
        service.stateAt(1)
        cluster.fault = null
        return id
    }

    @Test
    fun `a delete that failed is done at the next sweep, also when the fault is gone`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = suspendedWithNoDelete(cluster, service)
        cluster.deleteFails = false

        service.stateAt(2)

        assertEquals(emptyList<SandboxView>(), service.list("factory"))
        assertEquals(listOf(id), service.ended("factory").map { it.id })
    }

    @Test
    fun `an agent sandbox whose end has started runs no command`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = suspendedWithNoDelete(cluster, service)

        val refused = assertThrows(SandboxActionUnavailable::class.java) { service.runCommand(id, "id", "test-key") }

        assertEquals(
            "blocked: the end of the agent sandbox $id has started, so it runs nothing. The service deletes it " +
                "at the next sweep; then start a new one with a new key.",
            refused.message,
        )
    }

    @Test
    fun `the notice of an idle end says that no work was in the agent sandbox`() {
        val service = service()
        val id = service.started()

        service.stateAt(24)

        val deleted = "The agent sandbox $id is deleted, because there was no work in it before its idle end. " +
            "End its session in the account settings."
        assertTrue(deleted in service.told(), service.told().toString())
    }

    @Test
    fun `a repeat of a marked start that has ended is refused, also before a restart`() {
        val service = service()
        service.stop(service.start(keyed).id)

        assertThrows(StartEnded::class.java) { service.start(keyed) }
    }

    @Test
    fun `a defect in the sign-out is an error line with its stack and no message, and the delete still happens`(
        output: CapturedOutput,
    ) {
        signOutDefect = true
        val service = service()
        val id = service.started()

        service.stop(id)

        assertTrue("A defect in the service, at the agent sandbox $id" in output.out, output.out)
        assertTrue("java.lang.IllegalStateException" in output.out, output.out)
        assertTrue("at dev.kore.agentruntime" in output.out, output.out)
        assertFalse("no answer" in output.out, output.out)
        assertEquals(emptyList<SandboxView>(), service.list("factory"))
    }

    @Test
    fun `a defect in the check for a sign-in is an error line, and counts as signed in`(output: CapturedOutput) {
        signInDefect = true
        val service = service()
        val id = service.started()

        service.stop(id)

        assertTrue("A defect in the service, at the agent sandbox $id" in output.out, output.out)
        assertFalse("no answer" in output.out, output.out)
        assertTrue(service.told().any { "End its session" in it }, service.told().toString())
    }

    @Test
    fun `the next sweep throws a defect of the sign-out one time, after the delete`() {
        signOutDefect = true
        val service = service()
        service.stop(service.started())

        assertThrows(RuntimeException::class.java) { service.stateAt(1) }

        assertEquals(SandboxState.GONE, service.stateAt(2))
    }

    @Test
    fun `what the sweep throws holds no message of a defect in a sign-out or in a step of the sweep`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = service.started()
        signOutDefect = true
        service.stop(id)
        cluster.lostFails = true

        val thrown = assertThrows(RuntimeException::class.java) { service.stateAt(1) }

        val printed = thrown.stackTraceToString()
        assertFalse("no answer" in printed, printed)
        assertFalse("the list of actors is broken" in printed, printed)
        assertEquals("java.lang.IllegalStateException", thrown.message)
        assertEquals(listOf("java.lang.IllegalStateException"), thrown.suppressed.map { it.message })
    }

    @Test
    fun `a sign-out that the port refuses is no defect in the log`(output: CapturedOutput) {
        signOutFails = true
        val service = service()
        val id = service.started()

        service.stop(id)

        assertFalse("A defect in the service" in output.out, output.out)
    }

    @Test
    fun `a repeat of a marked start is refused while its end is not finished`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        service.start(keyed)
        cluster.fault = ActorFault.SUSPENDED
        cluster.deleteFails = true
        service.stateAt(1)
        cluster.fault = null

        assertThrows(StartEnded::class.java) { service.start(keyed) }
    }

    @Test
    fun `a repeat of a cut-off marked start is refused while its end is not finished`() {
        val cuts = CutOffBeforeKey(FakeSandboxCluster())
        val cluster = FaultingCluster(cuts)
        val service = service(cluster, OpenAdmission())
        assertThrows(Error::class.java) { service.start(keyed) }
        cuts.cutsOff = false
        cluster.fault = ActorFault.SUSPENDED
        cluster.deleteFails = true
        service.stateAt(1)
        cluster.fault = null

        assertThrows(StartEnded::class.java) { service.start(keyed) }
    }

    @Test
    fun `an end that a later sweep finishes signs out again, and is not listed as signed out if that fails`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = suspendedWithNoDelete(cluster, service)
        cluster.deleteFails = false
        signOutFails = true

        service.stateAt(2)

        assertEquals(2, done.count { it == "sign out $id" })
        assertEquals(listOf(false), service.ended("factory").map { it.signedOut })
        val failed = "The service could not sign out the agent sandbox $id. " +
            "End its session in the account settings now."
        assertTrue(failed in service.told(), service.told().toString())
    }

    @Test
    fun `each try of a stop signs out again`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = service.started()
        cluster.deleteFails = true
        assertThrows(SandboxActionFailed::class.java) { service.stop(id) }
        cluster.deleteFails = false

        service.stop(id)

        assertEquals(2, done.count { it == "sign out $id" })
    }

    @Test
    fun `a defect in one step of the sweep does not stop the delete of a suspended agent sandbox`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        service.started()
        cluster.fault = ActorFault.SUSPENDED
        cluster.lostFails = true

        val defect = assertThrows(RuntimeException::class.java) { service.stateAt(1) }

        assertEquals("java.lang.IllegalStateException", defect.message)
        assertEquals(emptyList<SandboxView>(), service.list("factory"))
    }

    @Test
    fun `a sign-in that was seen and whose file is gone counts as a failed sign-out`(output: CapturedOutput) {
        val service = service()
        val id = service.started()
        clock.atHour(23)
        service.list("factory")
        signedIn = false

        service.stop(id)

        assertEquals(listOf(false), service.ended("factory").map { it.signedOut })
        val failed = "The service could not sign out the agent sandbox $id. " +
            "End its session in the account settings now."
        assertTrue(failed in service.told(), service.told().toString())
        assertTrue("is gone after a sign-in, and no sign-out is proven" in output.out, output.out)
    }

    @Test
    fun `an agent sandbox with no sign-in is not listed as signed out`() {
        signedIn = false
        val service = service()

        val id = service.started()

        service.stop(id)

        assertEquals(listOf(false), service.ended("factory").map { it.signedOut })
        val deleted = "The agent sandbox $id is deleted, because it was stopped. " +
            "End its session in the account settings."
        assertEquals(listOf(deleted), service.told())
    }

    @Test
    fun `a sign-out that succeeded counts also when a later try finds no file, after a restart`() {
        val cluster = FaultingCluster()
        val first = service(cluster)
        val id = first.started()
        cluster.deleteFails = true
        assertThrows(SandboxActionFailed::class.java) { first.stop(id) }
        signedIn = false
        cluster.deleteFails = false
        val second = service(cluster)

        second.stop(id)

        assertEquals(listOf(true), second.ended("factory").map { it.signedOut })
        assertFalse(second.told().any { "could not sign out" in it }, second.told().toString())
    }

    @Test
    fun `the notices follow the last try of the sign-out`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = service.started()
        cluster.deleteFails = true
        signInUnknown = true
        signOutFails = true
        assertThrows(SandboxActionFailed::class.java) { service.stop(id) }
        signInUnknown = false

        assertThrows(SandboxActionFailed::class.java) { service.stop(id) }

        val failed = "The service could not sign out the agent sandbox $id. " +
            "End its session in the account settings now."
        assertTrue(failed in service.told(), service.told().toString())
    }

    @Test
    fun `with no archive adapter, a record that cannot be written does not stop the delete`() {
        val cluster = FaultingCluster()
        val service = service(cluster, noArchive = true)
        val id = service.started()
        cluster.storeFails = true

        service.stop(id)

        assertEquals(emptyList<SandboxView>(), service.list("factory"))
    }

    @Test
    fun `a lost agent sandbox is told as deleted with no archive`() {
        val cluster = LosesActors(FakeSandboxCluster())
        val service = service(cluster, noArchive = true)
        val id = service.started()
        cluster.gone += id

        service.stateAt(1)

        val deleted = "The agent sandbox $id is deleted, because it was not found. No archive of it exists"
        assertTrue(service.told().any { it.startsWith(deleted) }, service.told().toString())
    }

    @Test
    fun `an end that waits keeps its reason, also when the agent sandbox is due`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        suspendedWithNoDelete(cluster, service)
        service.stateAt(24)
        cluster.deleteFails = false

        service.stateAt(25)

        assertEquals(listOf(EndReason.SUSPENDED), service.ended("factory").map { it.endedBecause })
    }

    @Test
    fun `a suborg that cannot be listed does not stop the sweep of the others`() {
        val cluster = FaultingCluster()
        val service = service(cluster)
        service.started()
        cluster.fault = ActorFault.SUSPENDED
        cluster.brokenSuborg = "broken"

        val defect = assertThrows(RuntimeException::class.java) { service.stateAt(1) }

        assertEquals("java.lang.IllegalStateException", defect.message)
        assertEquals(emptyList<SandboxView>(), service.list("factory"))
    }

    @Test
    fun `a delete that fails at the sweep is logged with no output`(output: CapturedOutput) {
        val cluster = FaultingCluster()
        val service = service(cluster)
        service.started()
        cluster.deleteFails = true

        service.stateAt(24)

        assertTrue("The sweep tries the agent sandbox 7 again: no answer" in output.out, output.out)
        assertFalse("made-up-value" in output.out, output.out)
    }

    @Test
    fun `an end that is finished later is logged with no output`(output: CapturedOutput) {
        val cluster = FaultingCluster()
        val service = service(cluster)
        suspendedWithNoDelete(cluster, service)

        service.stateAt(2)

        assertTrue("The end of the agent sandbox 7 is finished later: no answer" in output.out, output.out)
        assertFalse("made-up-value" in output.out, output.out)
    }

    @Test
    fun `a time of use that is not stored is logged with no output`(output: CapturedOutput) {
        val cluster = FaultingCluster()
        val service = service(cluster)
        val id = service.started(signIn = false)
        cluster.storeFailsAfterRun = true

        service.runCommand(id, "id", "test-key")

        assertTrue("its time of use is not stored" in output.out, output.out)
        assertFalse("made-up-value" in output.out, output.out)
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

        val refused = assertThrows(SandboxActionUnavailable::class.java) { service.started() }

        assertEquals(
            "blocked: the history of the marked agent sandboxes of this service is damaged, so it starts no " +
                "marked one. Ask the owner of the service to repair it; the service log names the file.",
            refused.message,
        )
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
            listOf(
                "The agent sandbox 7 ends and is signed out. End its session in the account settings.",
                "The agent sandbox 7 is deleted, because it was stopped. End its session in the account settings.",
            ),
            service.told(),
        )
    }

    @Test
    fun `each owner notice writes one log line with no text of an adapter, so a restart leaves a record`(
        output: CapturedOutput,
    ) {
        signOutDefect = true
        val service = service()

        service.stop(service.started())

        val line = "The service could not sign out the agent sandbox 7. End its session in the account settings now."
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
            listOf("The service could not sign out the agent sandbox 7. End its session in the account settings now."),
            service.told(),
        )
    }

    @Test
    fun `with no confirmed archive it stays signed out, takes no work, and the archive is tried again`() {
        archives = false
        val service = service()
        val id = service.started()

        assertEquals(SandboxState.ARCHIVING, service.stateAt(24))
        assertThrows(SandboxNotHeld::class.java) { service.runCommand(id, "id", "test-key") }
        assertEquals(SandboxState.ARCHIVING, service.stateAt(25))

        assertEquals(listOf("sign out 7", "archive 7", "sign out 7", "archive 7"), done)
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
            val missing = "The agent sandbox 7 is deleted at its last end with no archive. " +
                "End its session in the account settings."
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

        assertEquals(4, done.count { it == "sign out 7" })
        assertEquals(
            listOf(
                "The service could not sign out the agent sandbox 7. End its session in the account settings now.",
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
            "The agent sandbox 7 is deleted at its last end. Only its archive from before that end is confirmed. " +
                "End its session in the account settings.",
            service.told().last(),
        )
    }

    @Test
    fun `an archive at the warning that is not confirmed is logged with the cause that the service gives`(output: CapturedOutput) {
        archives = false
        val service = service()
        val id = service.started()
        (20L..160L step 20).forEach {
            clock.atHour(it)
            service.touch(id)
        }

        service.stateAt(166)

        val line = "The archive at the warning of the agent sandbox 7 is not confirmed, because the archive store " +
            "did not confirm it. The next sweep tries again. Check the archive store."
        assertTrue(line in output.out, output.out)
        assertFalse("confirmed: no answer" in output.out, output.out)
    }

    @Test
    fun `the sign-out with no adapter says what to set and what the owner does`() {
        val refused = assertThrows(NoSignOutAdapter::class.java) { NoSignIn.signOut("7") }

        assertEquals(
            "No sign-out adapter is set. Set a SignInPort bean; until then, end the session in the account settings.",
            refused.message,
        )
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
