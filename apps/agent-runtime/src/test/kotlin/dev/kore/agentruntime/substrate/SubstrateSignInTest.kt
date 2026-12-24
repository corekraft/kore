package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.EndReason
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.holdingOlderIdentities
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SignInPort
import dev.kore.agentruntime.sandbox.StartEnded
import dev.kore.agentruntime.sandbox.WorkerNotRevoked
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class SubstrateSignInTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val started = Instant.parse("2026-12-23T08:00:00Z")

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 2),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val ids = object : SandboxIds {
        override fun next(): String = "7"
    }
    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }
    private val signedOut = mutableListOf<String>()
    private val signIns = object : SignInPort {
        override fun hasSignedIn(id: String) = true

        override fun signOut(id: String): Boolean {
            signedOut += id
            return true
        }
    }
    private val marked = SandboxRequest(
        "factory", "a6", "agent-runtime", "trial", "session-1", false, requestKey = "key-a", signIn = true,
    )

    private fun cluster(command: AteCommand = ate) = SubstrateSandboxCluster(
        command,
        AgentRuntimeSettings.Substrate(atespace = "trial-space", template = "sandbox-template"),
        SandboxRecordFiles(directory),
    ) { _, _ -> CommandResult("", "", 0) }

    private fun service(
        command: AteCommand = ate,
        identity: WorkerIdentityPort? = null,
        archive: ArchivePort = confirming,
    ) = SandboxService(
        if (identity == null) cluster(command) else cluster(command).holdingOlderIdentities(),
        settings,
        Clock.fixed(started, ZoneOffset.UTC),
        ids,
        archive,
        identity = identity,
        signIns = signIns,
    )

    private fun SandboxService.sweep() = ExpirySweeper(this, settings, Clock.fixed(started, ZoneOffset.UTC)).sweep()

    private fun listsActors(arguments: List<String>) = arguments[2] == "-a"

    private fun spec(signIn: Boolean) = SandboxSpec(
        "7", "factory", "agent-runtime", "agent-runtime", "trial", SandboxSize("standard", 4, 4), signIn = signIn,
    )

    private fun suspends() = ate.calls.filter { it.startsWith("suspend") }

    private val suspended = "The agent sandbox 7 was suspended, so a copy of its memory can exist. The service " +
        "deletes it with no archive. End its session in the account settings."

    private val crashed = "The agent sandbox 7 crashed and its files are gone. The service deletes it with no " +
        "archive. End its session in the account settings."

    private fun SandboxService.told() = notices("factory").map { it.message }

    @Test
    fun `the sweep deletes a marked agent sandbox that Substrate suspended, raises the alarm and tells the owner`(
        output: CapturedOutput,
    ) {
        val service = service()
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"

        service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        assertTrue(suspended in service.told(), service.told().toString())
        assertThrows(StartEnded::class.java) { service.start(marked) }
        assertTrue("ALARM: Substrate suspended the marked agent sandbox 7" in output.out)
        assertEquals(listOf("7"), service.ended("factory").map { it.id })
        assertEquals(emptyList<String>(), suspends())
    }

    @Test
    fun `the sweep deletes a marked agent sandbox that is suspending, also with no confirmed archive`() {
        val service = service(archive = ArchivePort { ArchiveResult.Failed("no archive adapter is set") })
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDING"

        service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        assertTrue(suspended in service.told(), service.told().toString())
    }

    @Test
    fun `the sweep deletes a crashed marked agent sandbox at once, with a sign-out and no wait for an archive`() {
        val service = service(archive = ArchivePort { ArchiveResult.Failed("no archive adapter is set") })
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_CRASHED"

        val unconfirmed = service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        assertEquals(emptyList<Any>(), unconfirmed)
        assertEquals(listOf("7"), signedOut)
        assertTrue(crashed in service.told(), service.told().toString())
        assertTrue(suspended !in service.told(), service.told().toString())
    }

    @Test
    fun `a crashed, suspending or suspended marked agent sandbox opens no terminal`() {
        val service = service()
        service.start(marked)

        listOf("ACTOR_STATE_CRASHED", "ACTOR_STATE_SUSPENDING", "ACTOR_STATE_SUSPENDED").forEach { state ->
            ate.actors["sandbox-7"] = state

            val refused = assertThrows(SandboxActionUnavailable::class.java) {
                service.openTerminal("7", "main", "socket-key", 24, 80)
            }

            assertEquals(
                "blocked: the agent sandbox 7 crashed or was suspended, so it runs nothing. The service deletes " +
                    "it at the next sweep; then start a new one with a new key.",
                refused.message,
                state,
            )
        }
    }

    @Test
    fun `before the sweep deletes it, a suspended marked agent sandbox runs no command and no resume`() {
        val service = service()
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        val before = ate.calls.count { it.startsWith("resume") }

        val command = assertThrows(SandboxActionUnavailable::class.java) { service.runCommand("7", "uname") }
        assertThrows(SandboxActionUnavailable::class.java) { service.resume("7") }

        assertEquals(
            "blocked: the agent sandbox 7 crashed or was suspended, so it runs nothing. The service deletes it " +
                "at the next sweep; then start a new one with a new key.",
            command.message,
        )
        assertEquals(before, ate.calls.count { it.startsWith("resume") })
    }

    @Test
    fun `a delete that keeps failing is an error line at every sweep`(output: CapturedOutput) {
        val service = service()
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        ate.broken += "delete"

        repeat(3) { service.sweep() }

        val errors = output.out.lines().filter { "ERROR" in it && "the marked agent sandbox 7 is not deleted" in it }
        assertEquals(3, errors.size, output.out)
    }

    @Test
    fun `a delete that fails is an error line with its cause, and the next sweep deletes it`(
        output: CapturedOutput,
    ) {
        val service = service()
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"
        ate.broken += "delete"

        service.sweep()

        val line = output.out.lines().single { "ERROR" in it && "the marked agent sandbox 7 is not deleted" in it }
        assertTrue("Substrate did not delete the actor: " in line, line)
        assertTrue("code = Unavailable" in line, line)
        assertTrue("Run kubectl-ate get actor sandbox-7 -a trial-space" in line, line)

        ate.broken -= "delete"
        service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
    }

    @Test
    fun `a faulted marked agent sandbox whose record is not removed is an error that names the records directory`(
        output: CapturedOutput,
    ) {
        val service = service({
            if (it.first() == "delete") {
                Files.delete(directory.resolve("7.json"))
                Files.createDirectories(directory.resolve("7.json/in-the-way"))
            }
            ate.run(it)
        })
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"

        service.sweep()

        val line = output.out.lines().single { "ERROR" in it && "the marked agent sandbox 7 is not deleted" in it }
        assertTrue("agent-runtime.substrate.records" in line, line)
        assertTrue("kubectl-ate" !in line, line)
    }

    @Test
    fun `a suspended marked agent sandbox is deleted also when its identity is not revoked, and revoked later`() {
        var down = true
        val revoked = mutableListOf<String>()
        val identities = object : WorkerIdentityPort {
            override fun issue(request: IdentityRequest) =
                IdentityAnswer.Issued("worker-${request.sandboxId}", emptyList(), emptyList(), request.expiresAt)

            override fun revoke(workerIdentityId: String) {
                check(!down) { "Identity is down." }
                revoked += workerIdentityId
            }
        }
        val service = service(identity = identities)
        service.start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"

        service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        assertEquals(listOf(EndReason.SUSPENDED), service.ended("factory").map { it.endedBecause })
        down = false
        service.sweep()
        assertEquals(listOf("worker-7"), revoked)
    }

    @Test
    fun `the sweep keeps a crashed agent sandbox with no mark until its archive is confirmed`() {
        val service = service(archive = ArchivePort { ArchiveResult.Failed("no archive adapter is set") })
        service.start(marked.copy(signIn = false, requestKey = "key-b"))
        ate.actors["sandbox-7"] = "ACTOR_STATE_CRASHED"

        service.sweep()

        assertEquals(setOf("sandbox-7"), ate.actors.keys)
    }

    @Test
    fun `the sweep leaves a suspended agent sandbox with no mark`() {
        val service = service()
        service.start(marked.copy(signIn = false, requestKey = "key-b"))
        ate.actors["sandbox-7"] = "ACTOR_STATE_SUSPENDED"

        service.sweep()

        assertEquals(setOf("sandbox-7"), ate.actors.keys)
    }

    @Test
    fun `the mark stays after a restart, and a suspend is still refused`() {
        cluster().create(spec(signIn = true), "session-1", started)
        cluster().setState("7", SandboxState.HELD, "session-2")

        val after = cluster()

        assertEquals(true, after.find("7")?.spec?.signIn)
        assertThrows(SandboxActionUnavailable::class.java) { after.suspend("7") }
        assertEquals(emptyList<String>(), suspends())
    }

    @Test
    fun `a marked agent sandbox is only made from the template, run and deleted, so no golden snapshot comes from it`() {
        val cluster = cluster()
        cluster.create(spec(signIn = true), "session-1", started)
        cluster.find("7")
        cluster.list("factory")
        cluster.runEnded("7")
        cluster.delete("7")

        val allowed = "get actor,create actor,resume actor,delete actor,create egress-policy,get egress-policy"
        assertEquals(allowed.split(',').toSet(), ate.calls.map { it.split(' ').take(2).joinToString(" ") }.toSet())
        assertEquals(1, ate.calls.count { it.endsWith("--template sandbox-template") })
    }

    @Test
    fun `a marked agent sandbox whose actor is gone ends with its sign-out, and its start does not run again`() {
        val service = service()
        service.start(marked)
        ate.actors.clear()
        assertThrows(SandboxNotFound::class.java) { service.get("7") }

        repeat(2) { service.sweep() }

        assertEquals(listOf("7"), signedOut)
        assertEquals(listOf("7"), service.ended("factory").map { it.id })
        assertEquals(2, service.notices("factory").size)
        assertThrows(StartEnded::class.java) { service.start(marked) }
        assertEquals(emptyList<SandboxRecord>(), SandboxRecordFiles(directory).all())
    }

    @Test
    fun `a list of actors that leaves one out ends no marked agent sandbox`() {
        val service = service({ if (listsActors(it)) AteResult(0, """{"actors":[]}""", "") else ate.run(it) })
        service.start(marked)

        service.sweep()

        assertEquals(emptyList<String>(), signedOut)
        assertEquals(listOf("7"), SandboxRecordFiles(directory).all().map { it.spec.id })
    }

    @Test
    fun `a stop that ends a marked agent sandbox during the sweep is not run a second time by it`() {
        var duringList: () -> Unit = {}
        val service = service({
            if (listsActors(it)) duringList.also { duringList = {} }()
            ate.run(it)
        })
        service.start(marked)
        duringList = { service.stop("7") }

        service.sweep()

        assertEquals(listOf("7"), signedOut)
        assertEquals(listOf("7"), service.ended("factory").map { it.id })
    }

    @Test
    fun `a stop whose revoke fails deletes the marked agent sandbox, and a sweep revokes later`() {
        val revoked = mutableListOf<String>()
        var revokeFails = true
        val identities = object : WorkerIdentityPort {
            override fun issue(request: IdentityRequest) =
                IdentityAnswer.Issued("worker-${request.sandboxId}", emptyList(), emptyList(), request.expiresAt)

            override fun revoke(workerIdentityId: String) {
                check(!revokeFails) { "Identity is down." }
                revoked += workerIdentityId
            }
        }
        val service = service(identity = identities)
        service.start(marked)

        service.stop("7")

        assertEquals(emptyMap<String, String>(), ate.actors)
        revokeFails = false
        service.sweep()
        assertEquals(listOf("worker-7"), revoked)
        assertEquals(listOf("7"), service.ended("factory").map { it.id })
    }

    @Test
    fun `a lost marked agent sandbox is recorded as ended only after its delete was asked and answered`() {
        service().start(marked)
        ate.actors.clear()
        val endedAtDelete = mutableListOf<Int>()
        lateinit var service: SandboxService
        service = service(
            AteCommand {
                if (it.first() == "delete") endedAtDelete += service.ended("factory").size
                ate.run(it)
            },
        )

        service.sweep()

        assertEquals(listOf(0), endedAtDelete)
        assertEquals(listOf(EndReason.LOST), service.ended("factory").map { it.endedBecause })
    }

    private fun startCutOffAtResume() {
        val cutOff = AteCommand { if (it.first() == "resume") throw Error("the service stops here") else ate.run(it) }
        assertThrows(Error::class.java) { service(cutOff).start(marked) }
    }

    @Test
    fun `a suspended marked agent sandbox with a sign-in ends with the alarm, also when its start did not finish`() {
        startCutOffAtResume()
        val service = service()

        service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        assertTrue(suspended in service.told(), service.told().toString())
    }

    @Test
    fun `a marked agent sandbox with a sign-in and no actor is signed out, also when its start did not finish`() {
        startCutOffAtResume()
        ate.actors.clear()

        service().sweep()

        assertEquals(listOf("7"), signedOut)
    }

    @Test
    fun `a marked agent sandbox whose start did not finish runs nothing, also with a sign-in`() {
        startCutOffAtResume()
        ate.actors["sandbox-7"] = "ACTOR_STATE_RUNNING"

        assertThrows(SandboxActionUnavailable::class.java) { service().runCommand("7", "uname") }
    }

    @Test
    fun `with a warm pool of 0, a service that starts again deletes a crashed marked sandbox at its next sweep`() {
        service(archive = NoArchiveAdapter).start(marked)
        ate.actors["sandbox-7"] = "ACTOR_STATE_CRASHED"

        service(archive = NoArchiveAdapter).sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
    }

    @Test
    fun `with no archive adapter, a start with no mark makes no actor`() {
        assertThrows(SandboxActionUnavailable::class.java) {
            service(archive = NoArchiveAdapter).start(marked.copy(signIn = false))
        }

        assertEquals(emptyList<String>(), ate.calls.filter { it.startsWith("create") })
    }

    @Test
    fun `no automatic path suspends a marked agent sandbox`() {
        val service = SandboxService(cluster(), settings, Clock.fixed(started, ZoneOffset.UTC), ids, confirming)
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true))

        val later = Clock.fixed(started.plusSeconds(25 * 3600), ZoneOffset.UTC)
        ExpirySweeper(service, settings, later).sweep()

        assertEquals(emptyList<String>(), ate.actors.keys.toList())
        assertEquals(emptyList<String>(), suspends())
    }
}
