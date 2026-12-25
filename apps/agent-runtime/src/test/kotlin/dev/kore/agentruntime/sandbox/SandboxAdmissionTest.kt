package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.admission.SHAPE_CONFLICT
import dev.kore.agentruntime.api.Api
import dev.kore.agentruntime.api.refuses
import dev.kore.agentruntime.api.start
import dev.kore.agentruntime.api.withApi
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Executor
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private class RecordingAdmission(var answer: Admission = Admission.Start) : AdmissionPort {
    val asked = mutableListOf<AdmissionRequest>()
    val released = mutableListOf<String>()

    override fun admit(request: AdmissionRequest): Admission {
        asked.add(request)
        return answer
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

    private fun service(of: SandboxCluster = cluster) = SandboxService(
        of, settings, clock, CountingIds(), FakeArchivePort(), admission = admission,
        refills = Executor(Runnable::run),
    )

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

    private fun repeatOfAWaitingStartIsRefused(first: Boolean) {
        val service = service()
        admission.answer = Admission.Wait("the node is full")
        assertThrows(SandboxWaiting::class.java) { service.start(request().copy(signIn = first)) }

        assertThrows(SignInChanged::class.java) { service.start(request().copy(signIn = !first)) }
        admission.answer = Admission.Start
        assertThrows(SignInChanged::class.java) { service.start(request().copy(signIn = !first)) }

        assertEquals(1, admission.asked.size)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(first, service.start(request().copy(signIn = first)).signIn)
    }

    @Test
    fun `a repeat that marks a waiting unmarked start is refused, each time`() =
        repeatOfAWaitingStartIsRefused(first = false)

    @Test
    fun `a repeat that drops the mark of a waiting start is refused, each time`() =
        repeatOfAWaitingStartIsRefused(first = true)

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

    private fun body(
        lane: String = "a6",
        product: String = "agent-runtime",
        idea: String = "sandboxes",
        live: Boolean = false,
        services: String = "[]",
    ) = """{"suborg":"factory","lane":"$lane","product":"$product","idea":"$idea","holder":"session-1",""" +
        """"live":$live,"services":$services}"""

    private fun Api.repeatWithOtherValueIsRefused(first: String, other: String, field: String, stored: String) {
        start(first, "key-a").andExpect(status().isCreated)

        start(other, "key-a")
            .refuses(409, "REQUEST_KEY_CONFLICT", changedMessage(field))
            .andExpect(content().string(not(containsString(stored))))
    }

    private fun changedMessage(field: String) =
        "blocked: an earlier start with this Idempotency-Key has another value of $field; send a new Idempotency-Key"

    @Test
    fun `a repeat with the same key and another lane is refused over HTTP, and names the lane`() =
        withApi(admission = admission) { repeatWithOtherValueIsRefused(body(), body(lane = "a7"), "lane", "a6") }

    @Test
    fun `a repeat with the same key and another product is refused over HTTP, and names the product`() =
        withApi(admission = admission) {
            repeatWithOtherValueIsRefused(body(), body(product = "other-product"), "product", "agent-runtime")
        }

    @Test
    fun `a repeat with the same key and another idea is refused over HTTP, and names the idea`() =
        withApi(admission = admission) {
            repeatWithOtherValueIsRefused(body(), body(idea = "other-idea"), "idea", "sandboxes")
        }

    @Test
    fun `a repeat with the same key and another size is refused over HTTP, and names the size`() =
        withApi(admission = admission) { repeatWithOtherValueIsRefused(body(), body(live = true), "size", "standard") }

    @Test
    fun `a repeat with the same key and other services is refused over HTTP, and names the services`() =
        withApi(admission = admission) {
            repeatWithOtherValueIsRefused(body(services = """["postgresql"]"""), body(), "services", "postgresql")
        }

    @Test
    fun `a waiting start with the same key and another lane is refused over HTTP while the node is still full`() {
        admission.answer = Admission.Wait("the node is full")

        withApi(admission = admission) {
            start(body(), "key-a").andExpect(status().isAccepted)

            start(body(lane = "a7"), "key-a").refuses(409, "REQUEST_KEY_CONFLICT", changedMessage("lane"))
        }
    }

    @Test
    fun `a waiting start with the same key and another lane is refused over HTTP once the node has room`() {
        admission.answer = Admission.Wait("the node is full")

        withApi(admission = admission) {
            start(body(), "key-a").andExpect(status().isAccepted)
            admission.answer = Admission.Start

            start(body(lane = "a7"), "key-a").refuses(409, "REQUEST_KEY_CONFLICT", changedMessage("lane"))
        }
    }

    @Test
    fun `a wait with no request key releases at once`() {
        admission.answer = Admission.Wait("the node is full")

        assertThrows(SandboxWaiting::class.java) { service().start(request(requestKey = null)) }

        assertEquals(admission.asked.map { it.sandboxId }, admission.released)
    }

    @Test
    fun `a create that fails after it made the sandbox keeps the place`() {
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
    fun `a shape conflict says what the caller can send`() {
        admission.answer = Admission.Refused(SHAPE_CONFLICT, "Release the sandbox, then call admit again.")

        val refused = assertThrows(AdmissionRefused::class.java) { service().start(request()) }

        assertEquals(SHAPE_CONFLICT, refused.code)
        assertEquals(
            "blocked: a start with this Idempotency-Key waits with another shape; " +
                "send the first request again unchanged, or send a new Idempotency-Key",
            refused.message,
        )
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
