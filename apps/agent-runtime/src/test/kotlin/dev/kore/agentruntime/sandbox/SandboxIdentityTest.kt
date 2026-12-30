package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.api.refuses
import dev.kore.agentruntime.api.start
import dev.kore.agentruntime.api.withApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.RecordingKubernetesApi
import dev.kore.agentruntime.identity.FakeWorkerIdentityPort
import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.identity.WorkerIdentityUnavailable
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete

private class RecordingIdentity(private val steps: MutableList<String>) : WorkerIdentityPort {
    val asked = mutableListOf<IdentityRequest>()
    var refusal: IdentityAnswer.Refused? = null
    var unanswered = false
    var revokeFails = false
    var failingWorkers = emptySet<String>()

    override fun issue(request: IdentityRequest): IdentityAnswer {
        asked.add(request)
        if (unanswered) throw WorkerIdentityUnavailable("Grants did not answer. Send the start again.")
        return refusal ?: IdentityAnswer.Issued("worker-${request.sandboxId}", emptyList(), emptyList(), request.expiresAt)
    }

    override fun revoke(workerIdentityId: String) {
        steps.add("revoke $workerIdentityId")
        check(!revokeFails && workerIdentityId !in failingWorkers) { "Identity is down." }
    }
}

private class OpenPlaces : AdmissionPort {
    val released = mutableListOf<String>()

    override fun admit(request: AdmissionRequest): Admission = Admission.Start

    override fun release(sandboxId: String) {
        released.add(sandboxId)
    }
}

class SandboxIdentityTest {
    private val now = Instant.parse("2026-12-22T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(4, 4),
            AgentRuntimeSettings.Dimensions(4, 6),
        ),
        warmPool = 0,
        quotas = mapOf("factory" to 8),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 48),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", "registry.example/agent-sandbox:1"),
    )

    private val ids = object : SandboxIds {
        private var last = 0

        override fun next(): String = "sbx-${++last}"
    }

    private val steps = mutableListOf<String>()
    private val identity = RecordingIdentity(steps)
    private val places = OpenPlaces()
    private val cluster = FakeSandboxCluster()

    private fun recording(of: SandboxCluster) = object : SandboxCluster by of {
        override fun delete(id: String) {
            steps.add("delete $id")
            of.delete(id)
        }
    }

    private fun service(of: SandboxCluster = recording(cluster)) = SandboxService(
        of,
        settings,
        clock,
        ids,
        FakeArchivePort(),
        admission = places,
        identity = identity,
    )

    private val request = SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false)

    @Test
    fun `a start issues one identity and the cluster adapter reads it back`() {
        val api = RecordingKubernetesApi()
        val adapter = KubernetesSandboxCluster(api, settings)
        api.answers["GET /api/v1/namespaces/agent-sandboxes/pods?labelSelector=kore.dev%2Fsuborg%3Dfactory"] =
            mapOf("items" to emptyList<Any>())

        val view = service(adapter).start(request)
        api.answers["GET /api/v1/namespaces/agent-sandboxes/pods/agent-sandbox-${view.id}"] =
            api.calls.single { it.verb == "POST" }.body!!

        val asked = identity.asked.single()
        assertEquals("worker-${view.id}", adapter.find(view.id)?.spec?.workerIdentityId)
        assertEquals(
            IdentityRequest(
                view.id,
                "factory",
                "agent-runtime",
                "a6",
                "sandboxes",
                "session-1",
                emptyList(),
                emptyList(),
                now.plusSeconds(24 * 3600),
            ),
            asked,
        )
    }

    @Test
    fun `a start with signIn asks for no worker identity and no outbound credential`() {
        val view = service().start(request.copy(signIn = true))

        assertEquals(emptyList<IdentityRequest>(), identity.asked)
        assertNull(cluster.find(view.id)?.spec?.workerIdentityId)
    }

    @Test
    fun `a refused identity creates nothing and releases the admission`() {
        identity.refusal = IdentityAnswer.Refused("GRANT_NOT_APPROVED", "Ask for the approval.")

        val refused = assertThrows(IdentityRefused::class.java) { service().start(request) }

        assertEquals("GRANT_NOT_APPROVED", refused.code)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(listOf(identity.asked.single().sandboxId), places.released)
    }

    @Test
    fun `a failed start with no answer from Identity creates nothing and releases the admission`() {
        identity.unanswered = true

        assertThrows(WorkerIdentityUnavailable::class.java) { service().start(request) }

        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(listOf(identity.asked.single().sandboxId), places.released)
    }

    @Test
    fun `the API answers 422 with the code of Identity`() {
        identity.refusal = IdentityAnswer.Refused("GRANT_NOT_APPROVED", "Ask for the approval.")

        withApi(identity = identity) {
            start(requestKey = "key-a").refuses(422, "GRANT_NOT_APPROVED", "Ask for the approval.")
        }
    }

    @Test
    fun `the API answers 503 with the code of a failed start, so the caller sends it again`() {
        identity.unanswered = true

        withApi(identity = identity) {
            start(requestKey = "key-b").refuses(
                503,
                "IDENTITY_UNAVAILABLE",
                "Grants did not answer. Send the start again.",
                retry = true,
            )
        }
    }

    @Test
    fun `a stop revokes before the delete`() {
        val service = service()
        val id = service.start(request).id

        service.stop(id)

        assertEquals(listOf("revoke worker-$id", "delete $id"), steps)
    }

    @Test
    fun `a failed revoke keeps the sandbox, and the next stop revokes again`() {
        val service = service()
        val id = service.start(request).id
        identity.revokeFails = true

        assertThrows(WorkerNotRevoked::class.java) { service.stop(id) }

        assertNotNull(cluster.find(id))
        assertEquals(emptyList<String>(), places.released)
        identity.revokeFails = false
        service.stop(id)
        assertEquals(listOf("revoke worker-$id", "revoke worker-$id", "delete $id"), steps)
    }

    @Test
    fun `a failed revoke of one sandbox does not stop the sweep of the others`() {
        val service = service()
        val stuck = service.start(request).id
        val free = service.start(request).id
        identity.failingWorkers = setOf("worker-$stuck")
        val later = Clock.fixed(now.plusSeconds(3 * 3600), ZoneOffset.UTC)

        ExpirySweeper(service, settings, later).sweep()

        assertNotNull(cluster.find(stuck))
        assertNull(cluster.find(free))
    }

    @Test
    fun `the API answers 409 and says to retry when the revoke fails`() {
        identity.revokeFails = true

        withApi(identity = identity, archive = FakeArchivePort()) {
            start(requestKey = "key-a")

            mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1")).andReturn().response.let {
                assertEquals(409, it.status)
                assertTrue(it.contentAsString.contains("WORKER_NOT_REVOKED"))
                assertTrue(it.contentAsString.contains("\"retry\":true"))
            }
        }
    }

    @Test
    fun `a create that fails after it stored the sandbox keeps its identity`() {
        val storing = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
                cluster.create(spec, holder, startedAt)
                throw IllegalStateException("the answer of the cluster got lost")
            }
        }

        assertThrows(IllegalStateException::class.java) { service(storing).start(request) }

        assertEquals(emptyList<String>(), steps)
    }

    @Test
    fun `a failed create revokes`() {
        val failing = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
                throw IllegalStateException("the cluster is down")
        }

        assertThrows(IllegalStateException::class.java) { service(failing).start(request) }

        val asked = identity.asked.single().sandboxId
        assertEquals(listOf("revoke worker-$asked"), steps)
        assertEquals(listOf(asked), places.released)
    }

    @Test
    fun `a stop with no identity port keeps a sandbox that has an identity`() {
        val id = service().start(request).id
        val withoutPort = SandboxService(recording(cluster), settings, clock, ids, FakeArchivePort())

        val kept = assertThrows(WorkerNotRevoked::class.java) { withoutPort.stop(id) }

        assertNotNull(cluster.find(id))
        assertEquals(
            "blocked: the worker identity of $id is not revoked; the agent sandbox stays until it is; " +
                "ask the owner of agent-runtime to set the worker identity port, then send the stop again",
            kept.message,
        )
    }

    @Test
    fun `a repeat of a failed start with the same request key starts with an active identity`() {
        val identities = FakeWorkerIdentityPort(emptySet())
        var failures = 1
        val failingOnce = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
                check(failures-- <= 0) { "the cluster is down" }
                return cluster.create(spec, holder, startedAt)
            }
        }
        fun at(time: Instant) = SandboxService(
            failingOnce,
            settings,
            Clock.fixed(time, ZoneOffset.UTC),
            ids,
            FakeArchivePort(),
            admission = places,
            identity = identities,
        )
        val repeated = request.copy(requestKey = "key-a")

        assertThrows(IllegalStateException::class.java) { at(now).start(repeated) }
        val view = at(now.plusSeconds(60)).start(repeated)

        assertTrue(identities.isActive("worker-${view.id}"))
    }

    @Test
    fun `a request key whose identities are used up asks for a new one`() {
        identity.refusal = IdentityAnswer.Refused("SANDBOX_ENDED", "Start a sandbox with a new sandbox id.")

        val refused = assertThrows(IdentityRefused::class.java) { service().start(request.copy(requestKey = "key-a")) }

        assertEquals(8, identity.asked.map { it.sandboxId }.distinct().size)
        assertEquals(
            "blocked: the worker identities of this Idempotency-Key are used up; send a new Idempotency-Key",
            refused.message,
        )
    }

    @Test
    fun `a repeat after a lost issue answer keeps one identity, the one of the started sandbox`() {
        val identities = FakeWorkerIdentityPort(emptySet())
        val issued = mutableSetOf<String>()
        var lost = true
        val losingOnce = object : WorkerIdentityPort by identities {
            override fun issue(request: IdentityRequest): IdentityAnswer {
                val answer = identities.issue(request)
                issued.add("worker-${request.sandboxId}")
                check(!lost.also { lost = false }) { "the answer of Identity got lost" }
                return answer
            }
        }
        var time = now
        val moving = object : Clock() {
            override fun instant(): Instant = time
            override fun getZone(): ZoneId = ZoneOffset.UTC
            override fun withZone(zone: ZoneId): Clock = this
        }
        val service =
            SandboxService(cluster, settings, moving, ids, FakeArchivePort(), admission = places, identity = losingOnce)
        val repeated = request.copy(requestKey = "key-a")

        assertThrows(IllegalStateException::class.java) { service.start(repeated) }
        time = now.plusSeconds(60)
        val view = service.start(repeated)

        assertEquals(setOf("worker-${view.id}"), issued.filter { identities.isActive(it) }.toSet())
    }

    @Test
    fun `an identity for another request refuses the start and asks for a new request key`() {
        identity.refusal = IdentityAnswer.Refused("SANDBOX_CONFLICT", "Use a new sandbox id.")

        val refused = assertThrows(IdentityRefused::class.java) { service().start(request.copy(requestKey = "key-a")) }

        assertEquals(1, identity.asked.size)
        assertEquals(
            "blocked: an earlier start with this Idempotency-Key is not finished; send a new Idempotency-Key",
            refused.message,
        )
    }
}
