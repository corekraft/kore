package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.HistoryFile
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class NoArchiveAdapterTest {
    @TempDir
    lateinit var directory: Path

    private var now = Instant.parse("2026-12-23T08:00:00Z")
    private val clock = object : Clock() {
        override fun instant(): Instant = now
        override fun getZone(): ZoneId = ZoneOffset.UTC
        override fun withZone(zone: ZoneId): Clock = this
    }
    private val cluster = FakeSandboxCluster()
    private val done = mutableListOf<String>()
    private var signedIn = true
    private var signOutFails = false
    private var readFails = false
    private var readThrows = false

    private val signIns = object : SignInPort {
        override fun hasSignedIn(id: String) = signedIn

        override fun signOut(id: String): Boolean {
            done += "sign out"
            check(!signOutFails) { "no answer" }
            return signedIn
        }
    }

    private val settings = settingsWith(warmPool = 0)

    private fun settingsWith(warmPool: Int) = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = warmPool,
        quotas = mapOf("factory" to 4),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun service(
        on: SandboxCluster = cluster,
        archive: ArchivePort = NoArchiveAdapter,
        identity: WorkerIdentityPort? = null,
        history: ServiceHistory = ServiceHistory(),
        results: ResultsPort = ResultsPort {
            done += "read"
            check(!readThrows) { "no answer" }
            !readFails
        },
    ): SandboxService {
        val under = if (identity == null) on else on.holdingOlderIdentities()
        val logged = object : SandboxCluster by under {
            override fun delete(id: String) {
                done += "delete"
                under.delete(id)
            }
        }
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        return SandboxService(
            logged, settings, clock, ids, archive,
            identity = identity, signIns = signIns, history = history, results = results,
        )
    }

    private fun SandboxService.started() =
        start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true)).id

    private fun SandboxService.told() = notices("factory").map { it.message }

    private fun SandboxService.sweepAfter(hours: Long) {
        now = now.plus(Duration.ofHours(hours))
        ExpirySweeper(this, settings, clock).sweep()
    }

    private fun deleted(cause: String = "it was stopped") =
        "The agent sandbox 7 is deleted, because $cause. No archive of it exists, because no archive adapter is set."
    private val endSession = "End its session in the account settings."
    private val signOutFailed = "Its sign-out failed. End its session in the account settings now."
    private val unread = "The last results were not read."

    private fun assertEnded(service: SandboxService, notice: String = "${deleted()} $endSession") {
        assertEquals(listOf("read", "sign out", "delete"), done)
        assertNull(cluster.find("7"))
        assertEquals(notice, service.told().last())
    }

    @Test
    fun `a stop by the owner reads the results, signs out, deletes and says that no archive exists`() {
        val service = service()

        service.stop(service.started())

        assertEnded(service)
    }

    @Test
    fun `24 hours with no work end a marked agent sandbox in the same way`() {
        val service = service()
        service.started()

        service.sweepAfter(24)

        assertEnded(service, "${deleted("there was no work in it before its idle end")} $endSession")
    }

    @Test
    fun `24 hours with no first sign-in end a marked agent sandbox in the same way`() {
        signedIn = false
        val service = service()
        val id = service.started()
        now = now.plus(Duration.ofHours(23))
        service.touch(id)

        service.sweepAfter(1)

        assertEnded(service, "${deleted("no sign-in was made in it in time")} $endSession")
    }

    @Test
    fun `the 7 day limit ends a marked agent sandbox in the same way`() {
        val service = service()
        val id = service.started()
        repeat(8) {
            now = now.plus(Duration.ofHours(20))
            service.touch(id)
        }

        service.sweepAfter(8)

        assertEnded(service, "${deleted("it reached its last end")} $endSession")
    }

    @Test
    fun `a failed sign-out still deletes, and the notice says so`() {
        signOutFails = true
        val service = service()

        service.stop(service.started())

        assertEnded(service, "${deleted()} $signOutFailed")
    }

    @Test
    fun `the refusal of a command in a marked agent sandbox does not send the caller to a start that is refused`() {
        val service = service()
        val marked = service.get(service.started())

        val refused = assertThrows(SandboxMarked::class.java) { service.requireUnmarked(marked) }

        assertEquals(
            "blocked: the agent sandbox ${marked.id} is marked for sign-in, so no agent client runs a command or " +
                "opens a terminal in it. The service starts no agent sandbox without signIn until the owner of " +
                "agent-runtime sets an archive adapter; get, list or stop this one",
            refused.message,
        )
    }

    @Test
    fun `a failed last read still deletes, and the notice says so`() {
        readFails = true
        val service = service()

        service.stop(service.started())

        assertEnded(service, "${deleted()} $unread $endSession")
    }

    @Test
    fun `a last read that throws still deletes, and the notice says so`() {
        readThrows = true
        val service = service()

        service.stop(service.started())

        assertEnded(service, "${deleted()} $unread $endSession")
    }

    @Test
    fun `with nothing that reads results, the notice says that they were not read`() {
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val service = SandboxService(cluster, settings, clock, ids, NoArchiveAdapter, signIns = signIns)

        service.stop(service.started())

        assertEquals("${deleted()} $unread $endSession", service.told().last())
    }

    @Test
    fun `an agent sandbox that does not run is not read, and it is deleted`() {
        val suspended = object : SandboxCluster by cluster {
            override fun fault(id: String) = ActorFault.SUSPENDED
        }
        val service = service(on = suspended)

        service.stop(service.started())

        assertEquals(listOf("sign out", "delete"), done)
        assertEquals("${deleted()} $unread $endSession", service.told().last())
    }

    @Test
    fun `an identity that is not revoked does not stop the delete`() {
        val identities = object : WorkerIdentityPort {
            override fun issue(request: IdentityRequest) =
                IdentityAnswer.Issued("worker-7", emptyList(), emptyList(), request.expiresAt)

            override fun revoke(workerIdentityId: String) = error("Identity is down.")
        }
        val service = service(identity = identities)

        service.stop(service.started())

        assertEnded(service)
    }

    private val revoked = mutableListOf<String>()
    private var identityDown = true
    private val identities = object : WorkerIdentityPort {
        override fun issue(request: IdentityRequest) =
            IdentityAnswer.Issued("worker-7", emptyList(), emptyList(), request.expiresAt)

        override fun revoke(workerIdentityId: String) {
            check(!identityDown) { "Identity is down." }
            revoked += workerIdentityId
        }
    }

    private fun restarted() =
        service(identity = identities, history = ServiceHistory(HistoryFile(directory.resolve("history.json"))))

    private val identity = "The worker identity of the agent sandbox 7"
    private val identityEnd = "2026-12-24T08:00:00Z"

    @Test
    fun `a revoke that failed stays open through a restart, is done at a sweep and is told`() {
        val first = restarted()
        first.stop(first.started())
        assertTrue("$identity is not revoked. It ends at $identityEnd." in first.told(), first.told().toString())
        identityDown = false

        val second = restarted()
        repeat(2) { second.sweepAfter(1) }

        assertEquals(listOf("worker-7"), revoked)
        assertEquals("$identity is revoked.", second.told().last())
    }

    @Test
    fun `a revoke that failed is tried no more when the identity has ended, and the owner is told`() {
        val first = restarted()
        first.stop(first.started())
        first.sweepAfter(24)
        identityDown = false

        first.sweepAfter(1)

        assertEquals(emptyList<String>(), revoked)
        assertEquals("$identity has ended at $identityEnd and was not revoked.", first.told().last())
    }

    private fun alarms(output: CapturedOutput) =
        output.out.lines().filter { "ERROR" in it && "agent sandbox 7 is still not revoked" in it }

    @Test
    fun `after 10 tries, a revoke that does not work is an error line that names the sandbox`(output: CapturedOutput) {
        val service = restarted()
        service.stop(service.started())
        repeat(8) { service.sweepAfter(0) }
        assertEquals(emptyList<String>(), alarms(output))

        service.sweepAfter(0)

        assertEquals(1, alarms(output).size, output.out)
    }

    @Test
    fun `after 1 hour, a revoke that does not work is an error line`(output: CapturedOutput) {
        val service = restarted()
        service.stop(service.started())

        service.sweepAfter(1)

        assertEquals(1, alarms(output).size, output.out)
    }

    @Test
    fun `a cluster that keeps no records offers no unmarked start, because none works either`() {
        val forgets = object : SandboxCluster by cluster {
            override val keepsRecords = false
        }

        val refused = assertThrows(SandboxActionUnavailable::class.java) { service(on = forgets).started() }

        assertEquals(
            "blocked: this service cannot start an agent sandbox that is marked for sign-in, because it does " +
                "not keep records through a restart; ask the owner of agent-runtime to run it on Agent Substrate",
            refused.message,
        )
    }

    private val unmarked = SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)
    private val note =
        "No archive adapter is set, so no transcript is kept, and an agent sandbox with no mark does not start."

    @Test
    fun `an agent sandbox with no mark does not start, and nothing is made`() {
        val refused = assertThrows(SandboxActionUnavailable::class.java) { service().start(unmarked) }

        assertEquals(
            "blocked: no archive adapter is set, so an agent sandbox with no mark could not end; ask the owner of " +
                "agent-runtime to set an archive adapter.",
            refused.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
    }

    @Test
    fun `the end of a marked agent sandbox fills no warm pool`() {
        val service = SandboxService(
            cluster, settingsWith(warmPool = 1), clock, object : SandboxIds {
                override fun next(): String = "7"
            },
            NoArchiveAdapter, signIns = signIns, refills = Executor(Runnable::run),
        )

        service.stop(service.started())

        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
    }

    @Test
    fun `the service says at its start, in each marked view and for the list that no archive is set`(
        output: CapturedOutput,
    ) {
        val service = service()
        service.started()

        assertTrue("No archive adapter is set" in output.out, output.out)
        assertEquals(note, service.archiveNote)
        assertEquals(note, service.list("factory").single().archiveNote)
    }

    @Test
    fun `with an archive adapter set, nothing says that no archive is set`() {
        val service = service(archive = ArchivePort { ArchiveResult.Failed("the archive store is down") })
        service.started()

        assertNull(service.archiveNote)
        assertNull(service.list("factory").single().archiveNote)
    }

    @Test
    fun `an archive adapter that fails still keeps a marked agent sandbox`() {
        val service = service(archive = ArchivePort { ArchiveResult.Failed("the archive store is down") })
        val id = service.started()

        assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

        assertNotNull(cluster.find(id))
    }
}
