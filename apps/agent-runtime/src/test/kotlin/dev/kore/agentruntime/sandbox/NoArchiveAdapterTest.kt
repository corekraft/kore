package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class NoArchiveAdapterTest {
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

        override fun signOut(id: String) {
            done += "sign out"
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

    private fun service(
        on: SandboxCluster = cluster,
        archive: ArchivePort = NoArchiveAdapter,
        identity: WorkerIdentityPort? = null,
        results: ResultsPort = ResultsPort {
            done += "read"
            check(!readThrows) { "no answer" }
            !readFails
        },
    ): SandboxService {
        val logged = object : SandboxCluster by on {
            override fun delete(id: String) {
                done += "delete"
                on.delete(id)
            }
        }
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        return SandboxService(logged, settings, clock, ids, archive, identity = identity, signIns = signIns, results = results)
    }

    private fun SandboxService.started() =
        start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true)).id

    private fun SandboxService.told() = notices("factory").map { it.message }

    private fun SandboxService.sweepAfter(hours: Long) {
        now = now.plus(Duration.ofHours(hours))
        ExpirySweeper(this, settings, clock).sweep()
    }

    private val deleted = "The agent sandbox 7 is deleted. No archive of it exists, because no archive adapter is set."
    private val endSession = "End its session in the account settings."
    private val signOutFailed = "Its sign-out failed. End its session in the account settings now."
    private val unread = "The service did not read its results a last time."

    private fun assertEnded(service: SandboxService, notice: String = "$deleted $endSession") {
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

        assertEnded(service)
    }

    @Test
    fun `24 hours with no first sign-in end a marked agent sandbox in the same way`() {
        signedIn = false
        val service = service()
        val id = service.started()
        now = now.plus(Duration.ofHours(23))
        service.touch(id)

        service.sweepAfter(1)

        assertEnded(service)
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

        assertEnded(service)
    }

    @Test
    fun `a failed sign-out still deletes, and the notice says so`() {
        signOutFails = true
        val service = service()

        service.stop(service.started())

        assertEnded(service, "$deleted $signOutFailed")
    }

    @Test
    fun `a failed last read still deletes, and the notice says so`() {
        readFails = true
        val service = service()

        service.stop(service.started())

        assertEnded(service, "$deleted $unread $endSession")
    }

    @Test
    fun `a last read that throws still deletes, and the notice says so`() {
        readThrows = true
        val service = service()

        service.stop(service.started())

        assertEnded(service, "$deleted $unread $endSession")
    }

    @Test
    fun `with nothing that reads results, the notice says that they were not read`() {
        val service = SandboxService(cluster, settings, clock, CountingIds(), NoArchiveAdapter, signIns = signIns)

        service.stop(service.started())

        assertEquals("$deleted $unread $endSession", service.told().last())
    }

    @Test
    fun `an agent sandbox that does not run is not read, and it is deleted`() {
        val suspended = object : SandboxCluster by cluster {
            override fun fault(id: String) = ActorFault.SUSPENDED
        }
        val service = service(on = suspended)

        service.stop(service.started())

        assertEquals(listOf("sign out", "delete"), done)
        assertEquals("$deleted $unread $endSession", service.told().last())
    }

    @Test
    fun `an identity that is not revoked stops no delete, is told, and is revoked at a later sweep`() {
        val revoked = mutableListOf<String>()
        var down = true
        val identities = object : WorkerIdentityPort {
            override fun issue(request: IdentityRequest) =
                IdentityAnswer.Issued("worker-7", emptyList(), emptyList(), request.expiresAt)

            override fun revoke(workerIdentityId: String) {
                check(!down) { "Identity is down." }
                revoked += workerIdentityId
            }
        }
        val service = service(identity = identities)

        service.stop(service.started())

        val notice = "$deleted Its worker identity is not revoked yet, and the service tries again. $endSession"
        assertEnded(service, notice)
        down = false
        repeat(2) { service.sweepAfter(1) }
        assertEquals(listOf("worker-7"), revoked)
    }

    @Test
    fun `an archive adapter that fails still keeps a marked agent sandbox`() {
        val service = service(archive = ArchivePort { ArchiveResult.Failed("the archive store is down") })
        val id = service.started()

        assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

        assertNotNull(cluster.find(id))
    }
}
