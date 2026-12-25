package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.EndReason
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.NoSignIn
import dev.kore.agentruntime.sandbox.QuotaExceeded
import dev.kore.agentruntime.sandbox.RunState
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.holdingOlderIdentities
import dev.kore.agentruntime.sandbox.signInFor
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SignInChanged
import dev.kore.agentruntime.sandbox.SignInPort
import dev.kore.agentruntime.sandbox.StartEnded
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

private class MovingClock(var now: Instant = Instant.parse("2026-12-23T08:00:00Z")) : Clock() {
    override fun instant(): Instant = now
    override fun getZone(): ZoneId = ZoneOffset.UTC
    override fun withZone(zone: ZoneId): Clock = this
}

class SubstrateRestartTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val clock = MovingClock()
    private var issued = 0
    private var fault: (String) -> Unit = {}

    private val settings = settingsOf(mapOf("factory" to 2, "single" to 1))

    private fun settingsOf(quotas: Map<String, Int>) = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = quotas,
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun cluster() = SubstrateSandboxCluster(
        { arguments -> ate.run(arguments.also { fault(it.first()) }) },
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    ) { actor, _ ->
        check(actor in ate.actors) { "no route to $actor" }
        CommandResult("hello", "", 0)
    }

    private fun started(
        identity: WorkerIdentityPort? = null,
        signIn: (SandboxCluster) -> SignInPort = { NoSignIn },
    ): SandboxService {
        val cluster = if (identity == null) cluster() else cluster().holdingOlderIdentities()
        return SandboxService(
            cluster,
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = "sbx-${++issued}"
            },
            admission = LocalAdmission(),
            identity = identity,
            signIns = signIn(cluster),
        )
    }

    private fun request(suborg: String = "factory", key: String? = null) = SandboxRequest(
        suborg = suborg,
        lane = "agent-runtime",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = "session-1",
        live = false,
        requestKey = key,
    )

    @Test
    fun `after a restart, a find and a list give each agent sandbox that Substrate runs`() {
        val before = started()
        val first = before.start(request(key = "key-a"))
        clock.now = clock.now.plusSeconds(60)
        val second = before.start(request())
        clock.now = clock.now.plusSeconds(60)
        before.touch(second.id)

        val after = started()

        assertEquals(listOf(first, second), after.list("factory"))
        assertEquals(first, after.get(first.id))
        assertEquals(true, after.startReporting(request(key = "key-a")).replayed)
        assertThrows(QuotaExceeded::class.java) { after.start(request()) }
        assertEquals(2, ate.actors.size)
        assertEquals(clock.now, cluster().find(second.id)?.lastActiveAt)
    }

    @Test
    fun `after a restart, the run state and version of an agent sandbox are the ones remembered`() {
        val view = started().start(request())
        val record = checkNotNull(cluster().find(view.id))

        cluster().remember(record.copy(runState = RunState.SUSPENDED, runVersion = 3, runRequestId = "req-3"))

        val after = checkNotNull(cluster().find(view.id))
        assertEquals(RunState.SUSPENDED, after.runState)
        assertEquals(3L, after.runVersion)
        assertEquals("req-3", after.runRequestId)
    }

    @Test
    fun `a record file from before the run state fields reads as RUNNING at version 0`() {
        val spec = SandboxSpec(
            "sbx-8", "factory", "agent-runtime", "agent-runtime", "sandboxes", SandboxSize("standard", 4, 4),
        )
        cluster().create(spec, "session-1", clock.now)
        val file = directory.resolve("sbx-8.json")
        val old = JsonMapper.builder().build().readTree(Files.readString(file)) as ObjectNode
        listOf("runState", "runVersion", "runRequestId").forEach { old.remove(it) }
        Files.writeString(file, old.toString())

        val after = checkNotNull(cluster().find("sbx-8"))
        assertEquals(RunState.RUNNING, after.runState)
        assertEquals(0L, after.runVersion)
        assertNull(after.runRequestId)
    }

    @Test
    fun `a start of an agent sandbox that is already remembered keeps its run state and its version`() {
        val spec = SandboxSpec(
            "sbx-9", "factory", "agent-runtime", "agent-runtime", "sandboxes", SandboxSize("standard", 4, 4),
        )
        cluster().create(spec, "session-1", clock.now)
        cluster().remember(
            checkNotNull(cluster().find("sbx-9"))
                .copy(runState = RunState.SUSPENDED, runVersion = 3, runRequestId = "req-3"),
        )

        cluster().create(spec, "session-1", clock.now)

        val after = checkNotNull(cluster().find("sbx-9"))
        assertEquals(RunState.SUSPENDED, after.runState)
        assertEquals(3L, after.runVersion)
        assertEquals("req-3", after.runRequestId)
    }

    @Test
    fun `after a restart, an expiry that stopped partway still answers as expired`() {
        val before = started()
        val view = before.start(request())
        clock.now = clock.now.plusSeconds(3 * 3600)

        ExpirySweeper(before, settings, clock).sweep()

        assertThrows(SandboxExpired::class.java) { started().get(view.id) }
    }

    @Test
    fun `a start whose record cannot be stored leaves no actor, and says which setting to fix`() {
        fault = { if (it == "resume") Files.createDirectory(directory.resolve("sbx-1.partial")) }

        val refused = assertThrows(SubstrateFailed::class.java) { started().start(request()) }

        assertTrue("agent-runtime.substrate.records" in refused.message.orEmpty(), refused.message)
        assertEquals(emptyList<String>(), ate.actors.keys.toList())
    }

    @Test
    fun `a defect in the store of the time of use is not hidden behind the answer of the command`() {
        val inner = cluster()
        val defective = object : SandboxCluster by inner, SandboxActions by inner {
            override fun remember(record: SandboxRecord) = error("a defect")
        }
        val ids = object : SandboxIds {
            override fun next(): String = "sbx-${++issued}"
        }
        val service = SandboxService(defective, settings, clock, ids)
        val view = service.start(request())

        assertThrows(IllegalStateException::class.java) { service.runCommand(view.id, "echo hello") }
    }

    @Test
    fun `a command that ran is answered, also when its time of use cannot be stored`() {
        val service = started()
        val view = service.start(request())
        Files.createDirectory(directory.resolve("${view.id}.partial"))

        assertEquals("hello", service.runCommand(view.id, "echo hello").stdout)
    }

    @Test
    fun `a repeat of a start at the last place of the quota succeeds`() {
        ate.broken += listOf("resume", "delete")
        assertThrows(SubstrateFailed::class.java) { started().start(request("single", key = "key-a")) }
        ate.broken.clear()
        assertThrows(QuotaExceeded::class.java) { started().start(request("single", key = "key-b")) }

        val repeat = started().startReporting(request("single", key = "key-a"))

        assertEquals(false, repeat.replayed)
        assertEquals(SandboxState.HELD, repeat.view.state)
        assertEquals(listOf("ACTOR_STATE_RUNNING"), ate.actors.values.toList())
        assertEquals(listOf(repeat.view), started().list("single"))
    }

    @Test
    fun `a late repeat of a start does not undo a stop that is not done`() {
        ate.broken += listOf("resume", "delete")
        assertThrows(SubstrateFailed::class.java) { started().start(request(key = "key-a")) }
        ate.broken.clear()
        val stopping = started()
        assertThrows(ArchiveNotConfirmed::class.java) { stopping.stop(stopping.list("factory").single().id) }

        assertThrows(SandboxNotHeld::class.java) { started().start(request(key = "key-a")) }

        assertEquals(SandboxState.ARCHIVING, started().list("factory").single().state)
    }

    @Test
    fun `a stop during a repeated start is not undone`() {
        ate.broken += listOf("resume", "delete")
        val service = started()
        assertThrows(SubstrateFailed::class.java) { service.start(request(key = "key-a")) }
        ate.broken.clear()
        val id = service.list("factory").single().id
        fault = { if (it == "resume") assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) } }

        service.start(request(key = "key-a"))

        assertEquals(SandboxState.ARCHIVING, service.list("factory").single().state)
    }

    @Test
    fun `after a restart a stored sandbox ends also when its suborg has no quota of its own`() {
        started().start(request())
        clock.now = clock.now.plusSeconds(2 * 3600)
        val restarted = started()

        ExpirySweeper(restarted, settingsOf(emptyMap()), clock).sweep()

        assertEquals(SandboxState.ARCHIVING, restarted.list("factory").single().state)
    }

    @Test
    fun `a record file that cannot be read stops no other end, and every caller is told of it once`() {
        val service = started()
        service.start(request())
        Files.writeString(directory.resolve("bad.json"), "not a record")
        clock.now = clock.now.plusSeconds(2 * 3600)

        repeat(2) { ExpirySweeper(service, settings, clock).sweep() }

        assertEquals(SandboxState.ARCHIVING, service.list("factory").single().state)
        assertEquals(
            listOf(
                "The service could not read the record of the agent sandbox bad, so it did not end it. " +
                    "End its session in the account settings. Then restore bad.json in the directory of " +
                    "agent-runtime.substrate.records; the service log names the cause. If you cannot restore the " +
                    "file, stop and ask agent-runtime.",
            ),
            service.notices("factory") { _, _ -> false }.map { it.message },
        )
    }

    @Test
    fun `a record that cannot be read again after its repair is a new notice with a new id`() {
        var service = started()
        service.start(request())
        val bad = directory.resolve("bad.json")
        fun sweep() = ExpirySweeper(service, settings, clock).sweep()
        Files.writeString(bad, "not a record")
        sweep()
        service = started()
        sweep()
        Files.delete(bad)
        sweep()
        Files.writeString(bad, "not a record")

        sweep()

        val told = service.notices("factory") { _, _ -> false }
        assertEquals(2, told.size)
        assertEquals(2, told.map { it.id }.toSet().size)
    }

    @Test
    fun `after a restart, an archive confirmed at the warning still counts at the last end`() {
        var answer: ArchiveResult = ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b")
        val signedIn = object : SignInPort {
            override fun hasSignedIn(id: String) = true

            override fun signOut(id: String) = true
        }
        fun service() = SandboxService(
            cluster(),
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = "sbx-${++issued}"
            },
            ArchivePort { answer },
            admission = LocalAdmission(),
            signIns = signedIn,
        )
        val first = service()
        val id = first.start(request().copy(signIn = true)).id
        repeat(8) {
            clock.now = clock.now.plusSeconds(20 * 3600)
            first.touch(id)
        }
        clock.now = clock.now.plusSeconds(6 * 3600)
        ExpirySweeper(first, settings, clock).sweep()
        answer = ArchiveResult.Failed("no storage")
        clock.now = clock.now.plusSeconds(2 * 3600)
        val restarted = service()

        ExpirySweeper(restarted, settings, clock).sweep()

        assertTrue("Only its archive" in restarted.notices("factory").single { "last end" in it.message }.message)
    }

    @Test
    fun `a late repeat of a cut-off start does not move its start time or its time of use`() {
        fault = { if (it == "resume") throw Error("the service stops here") }
        assertThrows(Error::class.java) { started().start(request(key = "key-a")) }
        fault = {}
        val first = clock.now
        clock.now = clock.now.plusSeconds(3600)

        val repeated = started().start(request(key = "key-a"))

        assertEquals(first to first, repeated.startedAt to cluster().find(repeated.id)?.lastActiveAt)
        assertEquals(first, started().list("factory").single().startedAt)
    }

    @Test
    fun `a record file that cannot be read counts against the quota, because its actor can still run`() {
        Files.writeString(directory.resolve("bad.json"), "not a record")

        val refused = assertThrows(QuotaExceeded::class.java) { started().start(request("single")) }

        val named = "It counts each record that cannot be read: bad. Restore its record file. If you cannot, " +
            "stop and ask agent-runtime."
        assertTrue(named in refused.message.orEmpty(), refused.message)
    }

    private fun repeatWithAnotherMarkIsRefused(cutAt: String, first: Boolean) {
        fault = { if (it == cutAt) throw Error("the service stops here") }
        assertThrows(Error::class.java) { started().start(request(key = "key-a").copy(signIn = first)) }
        fault = {}
        val actors = ate.actors.toMap()

        val service = started()
        repeat(2) {
            assertThrows(SignInChanged::class.java) { service.start(request(key = "key-a").copy(signIn = !first)) }
        }

        assertEquals(actors, ate.actors)
        assertEquals(actors.map { first }, started().list("factory").map { it.signIn })
    }

    @Test
    fun `a repeat with a mark of a cut-off unmarked start is refused, and the actor is not started`() =
        repeatWithAnotherMarkIsRefused(cutAt = "resume", first = false)

    @Test
    fun `a repeat with no mark of a marked start cut off before its actor is refused, and no actor is made`() =
        repeatWithAnotherMarkIsRefused(cutAt = "create", first = true)

    private fun aSweepEndsTheCutOffStart(cutAt: String, reason: EndReason, leftAs: String? = null) {
        val marked = request(key = "key-a").copy(signIn = true)
        fault = { if (it == cutAt) throw Error("the service stops here") }
        assertThrows(Error::class.java) { started(signIn = ::signInFor).start(marked) }
        fault = {}
        leftAs?.let { state -> ate.actors.keys.toList().forEach { ate.actors[it] = state } }
        val service = started(signIn = ::signInFor)

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        assertEquals(listOf(reason), service.ended("factory").map { it.endedBecause })
        val id = service.ended("factory").single().id
        val suspended = "The agent sandbox $id was suspended, so a copy of its memory can exist. The service " +
            "deletes it with no archive. End its session in the account settings."
        val crashed = "The agent sandbox $id crashed and its files are gone. The service deletes it with no " +
            "archive. End its session in the account settings."
        val lost = "The agent sandbox $id is deleted, because it was not found. " +
            "End its session in the account settings."
        assertEquals(
            listOfNotNull(
                suspended.takeIf { reason == EndReason.SUSPENDED },
                crashed.takeIf { reason == EndReason.CRASHED },
                "The service could not check for a sign-in in the agent sandbox $id, and it could not sign " +
                    "out. If you signed in there, end its session in the account settings.",
                lost.takeIf { reason == EndReason.LOST },
            ),
            service.notices("factory").map { it.message },
        )
        assertThrows(StartEnded::class.java) { service.start(marked) }
    }

    @Test
    fun `a sweep ends a marked start cut off before its actor, and its repeat is refused`() =
        aSweepEndsTheCutOffStart(cutAt = "create", reason = EndReason.LOST)

    @Test
    fun `a sweep ends a marked start cut off before its resume, and its repeat is refused`() =
        aSweepEndsTheCutOffStart(cutAt = "resume", reason = EndReason.SUSPENDED)

    @Test
    fun `a sweep ends a cut-off marked start whose actor crashed, and its repeat is refused`() =
        aSweepEndsTheCutOffStart(cutAt = "resume", reason = EndReason.CRASHED, leftAs = "ACTOR_STATE_CRASHED")

    @Test
    fun `a sweep revokes the worker identity of a marked start cut off before its actor`() {
        val revoked = mutableListOf<String>()
        val identities = object : WorkerIdentityPort {
            override fun issue(request: IdentityRequest) =
                IdentityAnswer.Issued("worker-${request.sandboxId}", emptyList(), emptyList(), request.expiresAt)

            override fun revoke(workerIdentityId: String) {
                revoked += workerIdentityId
            }
        }
        fault = { if (it == "create") throw Error("the service stops here") }
        assertThrows(Error::class.java) { started(identities).start(request(key = "key-a").copy(signIn = true)) }
        fault = {}

        ExpirySweeper(started(identities), settings, clock).sweep()

        assertEquals(1, revoked.size, revoked.toString())
    }

    @Test
    fun `a marked agent sandbox whose start did not finish and whose actor runs says to send the start again`() {
        fault = { if (it == "resume") throw Error("the service stops here") }
        assertThrows(Error::class.java) { started().start(request(key = "key-a").copy(signIn = true)) }
        fault = {}
        ate.actors.keys.toList().forEach { ate.actors[it] = "ACTOR_STATE_RUNNING" }
        val service = started()
        val id = service.list("factory").single().id

        val refused = assertThrows(SandboxActionUnavailable::class.java) { service.runCommand(id, "uname") }

        assertEquals(
            "blocked: the start of the agent sandbox $id did not finish, so it runs nothing. Send the start " +
                "again with its Idempotency-Key, or stop it.",
            refused.message,
        )
    }

    @Test
    fun `until a revoke works, no new agent sandbox gets the sandbox id of that identity`() {
        val identities = object : WorkerIdentityPort {
            override fun issue(request: IdentityRequest) =
                IdentityAnswer.Refused("NOT_ASKED", "A start with signIn asks for no identity.")

            override fun revoke(workerIdentityId: String) = error("Identity is down.")
        }
        fault = { if (it == "resume") throw Error("the service stops here") }
        assertThrows(Error::class.java) { started(identities).start(request(key = "key-a").copy(signIn = true)) }
        fault = {}
        val cutOff = cluster().list("factory").single().spec.id
        ate.actors.clear()
        val service = started(identities)
        ExpirySweeper(service, settings, clock).sweep()

        val again = service.start(request(key = "key-a").copy(signIn = true))

        assertNotEquals(cutOff, again.id)
    }

    @Test
    fun `a start that a restart cut off is done again by its repeat, not reported as done`() {
        fault = { if (it == "resume") throw Error("the service stops here") }
        assertThrows(Error::class.java) { started().start(request("single", key = "key-a")) }
        fault = {}

        val repeat = started().startReporting(request("single", key = "key-a"))

        assertEquals(false, repeat.replayed)
        assertEquals(listOf("ACTOR_STATE_RUNNING"), ate.actors.values.toList())
    }
}
