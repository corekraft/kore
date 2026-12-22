package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.admission.SHAPE_CONFLICT
import dev.kore.agentruntime.api.refuses
import dev.kore.agentruntime.api.start
import dev.kore.agentruntime.api.withApi
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private class RecordingAdmission(var answer: Admission = Admission.Start) : AdmissionPort {
    val asked = mutableListOf<AdmissionRequest>()
    val released = mutableListOf<String>()
    val first = ArrayDeque<Admission>()

    override fun admit(request: AdmissionRequest): Admission {
        asked.add(request)
        return first.removeFirstOrNull() ?: answer
    }

    override fun release(sandboxId: String) {
        released.add(sandboxId)
    }
}

class SandboxAdmissionTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-22T08:00:00Z"), ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(4, 4),
            AgentRuntimeSettings.Dimensions(4, 6),
        ),
        warmPool = 2,
        quotas = mapOf("factory" to 8),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private class CountingIds : SandboxIds {
        private var last = 0

        override fun next(): String = "sbx-${++last}"
    }

    private class FailingCreate(private val cluster: SandboxCluster = FakeSandboxCluster()) : SandboxCluster by cluster {
        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
            throw IllegalStateException("the cluster is down")
    }

    private val cluster = FakeSandboxCluster()
    private val admission = RecordingAdmission()

    private fun service(of: SandboxCluster = cluster) =
        SandboxService(of, settings, clock, CountingIds(), FakeArchivePort(), admission = admission)

    private fun request(requestKey: String? = "key-a", services: List<String> = emptyList()) =
        SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false, requestKey, services)

    @Test
    fun `a start asks for the cpu limits, the memory limits and the overhead of the sandbox`() {
        service().start(request(services = listOf("postgresql")))

        val asked = admission.asked.single()
        assertEquals(4000, asked.cpuMillis)
        assertEquals(4096 + 512 + 1224, asked.memoryMiB)
        assertEquals(listOf("postgresql"), asked.services)
        assertEquals(listOf("factory", "agent-runtime", "a6"), listOf(asked.suborg, asked.product, asked.lane))
    }

    @Test
    fun `a start that must wait creates nothing and answers with the reason`() {
        admission.answer = Admission.Wait("the node is full")

        val waiting = assertThrows(SandboxWaiting::class.java) { service().start(request()) }

        assertEquals("the node is full", waiting.reason)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<String>(), admission.released)
    }

    @Test
    fun `a start that is refused creates nothing and keeps the code of Lanes`() {
        admission.answer = Admission.Refused("shape-too-large", "Ask for a smaller shape.")

        val refused = assertThrows(AdmissionRefused::class.java) { service().start(request()) }

        assertEquals("shape-too-large", refused.code)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
    }

    @Test
    fun `a repeated start with one request key asks about the same sandbox`() {
        val service = service()
        admission.answer = Admission.Wait("the node is full")
        assertThrows(SandboxWaiting::class.java) { service.start(request()) }
        admission.answer = Admission.Start

        val view = service.start(request())

        assertEquals(listOf(view.id, view.id), admission.asked.map { it.sandboxId })
        assertEquals(view.id, service.start(request()).id)
        assertEquals(2, admission.asked.size)
    }

    @Test
    fun `a wait with no request key releases at once`() {
        admission.answer = Admission.Wait("the node is full")

        assertThrows(SandboxWaiting::class.java) { service().start(request(requestKey = null)) }

        assertEquals(admission.asked.map { it.sandboxId }, admission.released)
    }

    @Test
    fun `a stop and a failed create release`() {
        val service = service()
        val view = service.start(request())

        service.stop(view.id)

        assertEquals(view.id, admission.released.first())
        admission.released.clear()
        assertThrows(IllegalStateException::class.java) { service(FailingCreate()).start(request("key-b")) }
        assertEquals(listOf(admission.asked.last().sandboxId), admission.released)
    }

    @Test
    fun `a repeated start with another shape gives up the unstarted place and asks again`() {
        admission.first.add(Admission.Refused(SHAPE_CONFLICT, "Release the sandbox, then call admit again."))

        val view = service().start(request())

        assertEquals(listOf(view.id, view.id), admission.asked.map { it.sandboxId })
        assertEquals(listOf(view.id), admission.released)
    }

    @Test
    fun `a create that fails after it stored the sandbox keeps the place`() {
        val storing = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
                cluster.create(spec, holder, startedAt)
                throw IllegalStateException("the answer of the cluster got lost")
            }
        }

        assertThrows(IllegalStateException::class.java) { service(storing).start(request()) }

        assertEquals(emptyList<String>(), admission.released)
    }

    @Test
    fun `a failed create keeps the place when the cluster cannot say that no sandbox exists`() {
        val dark = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
                throw IllegalStateException("the cluster is down")

            override fun find(id: String): SandboxRecord? = throw IllegalStateException("the cluster is down")
        }

        assertThrows(IllegalStateException::class.java) { service(dark).start(request()) }

        assertEquals(emptyList<String>(), admission.released)
    }

    @Test
    fun `a refill that must wait creates nothing`() {
        admission.answer = Admission.Wait("the node is full")

        val created = WarmPool(cluster, settings, clock, CountingIds(), admission).refill("factory")

        assertEquals(emptyList<SandboxRecord>(), created)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(admission.asked.map { it.sandboxId }, admission.released)
    }

    @Test
    fun `the API answers 202 with waitReason`() {
        admission.answer = Admission.Wait("the node is full")

        withApi(admission = admission) {
            start(requestKey = "key-a")
                .andExpect(status().isAccepted)
                .andExpect(jsonPath("$.waitReason").value("the node is full"))
                .andExpect(jsonPath("$.step").value("waiting"))
        }
    }

    @Test
    fun `the API answers 422 with the code of Lanes`() {
        admission.answer = Admission.Refused("shape-too-large", "Ask for a smaller shape.")

        withApi(admission = admission) {
            start(requestKey = "key-a").refuses(422, "shape-too-large", "Ask for a smaller shape.")
        }
    }
}
