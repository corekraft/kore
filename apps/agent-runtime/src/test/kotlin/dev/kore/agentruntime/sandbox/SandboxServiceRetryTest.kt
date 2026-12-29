package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Callable
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxServiceRetryTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-21T08:00:00Z"), ZoneOffset.UTC)

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        quotas = mapOf("factory" to 1, "growth" to 5),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 12),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )

    private class CountingIds : SandboxIds {
        var issued = 0
            private set

        override fun next(): String = "sbx-${++issued}"
    }

    private class RecordingCluster(private val inner: SandboxCluster) : SandboxCluster by inner {
        var creates = 0
            private set

        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
            creates++
            return inner.create(spec, holder, startedAt)
        }
    }

    private class TemplateSizedCluster(private val inner: SandboxCluster) : SandboxCluster by inner {
        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
            inner.create(spec.copy(size = SandboxSize(spec.size.name, 8, 16)), holder, startedAt)
    }

    private val cluster = RecordingCluster(FakeSandboxCluster())
    private val ids = CountingIds()
    private val service = SandboxService(cluster, settings, clock, ids)

    private fun request(suborg: String = "growth", holder: String = "session-1", requestKey: String? = null) =
        SandboxRequest(
            suborg = suborg,
            lane = "agent-runtime-a6",
            product = "agent-runtime",
            idea = "sandboxes",
            holder = holder,
            live = false,
            requestKey = requestKey,
        )

    @Test
    fun `of two starts at once with one request key, one creates and the other is reported as a replay`() {
        val threads = Executors.newFixedThreadPool(2)
        val start = Callable { service.startReporting(request(requestKey = "key-a")) }

        val results = threads.invokeAll(listOf(start, start)).map { it.get() }
        threads.shutdown()

        assertEquals(listOf(false, true), results.map { it.replayed }.sorted())
        assertEquals(1, cluster.creates)
    }

    @Test
    fun `start with the same request key twice gives one agent sandbox with the same id`() {
        val first = service.start(request("factory", requestKey = "key-a"))

        val repeat = service.start(request("factory", requestKey = "key-a"))

        assertEquals(first, repeat)
        assertEquals(1, cluster.creates)
        assertEquals(1, ids.issued)
        assertEquals(1, cluster.list("factory").size)
    }

    @Test
    fun `the repeat of a start returns the stored view, not the holder of the repeated request`() {
        val first = service.start(request(holder = "session-1", requestKey = "key-a"))

        val repeat = service.start(request(holder = "session-2", requestKey = "key-a"))

        assertEquals("session-1", repeat.holder)
        assertEquals(first, repeat)
        assertEquals(1, cluster.creates)
    }

    @Test
    fun `with the compare on, a repeat that changes the lane is a conflict naming the lane, and creates nothing`() {
        service.start(request(requestKey = "key-a"))
        val created = cluster.creates

        val refused = assertThrows(RequestKeyChanged::class.java) {
            service.startReporting(request(requestKey = "key-a").copy(lane = "agent-runtime-a7"), compareFields = { true })
        }

        assertEquals("lane", refused.field)
        assertEquals(created, cluster.creates)
    }

    @Test
    fun `with the compare on, a repeat that changes the lane gives the stored view to a caller who cannot see it`() {
        val first = service.start(request(requestKey = "key-a"))

        val repeat = service.startReporting(
            request(requestKey = "key-a").copy(lane = "agent-runtime-a7"),
            compareFields = { true },
            canSee = { false },
        )

        assertTrue(repeat.replayed)
        assertEquals(first, repeat.view)
        assertEquals(1, cluster.creates)
    }

    @Test
    fun `with the compare off, a repeat that changes the lane gives the stored view and creates nothing`() {
        val first = service.start(request(requestKey = "key-a"))

        val repeat = service.startReporting(request(requestKey = "key-a").copy(lane = "agent-runtime-a7"))

        assertTrue(repeat.replayed)
        assertEquals(first, repeat.view)
        assertEquals(1, cluster.creates)
    }

    @Test
    fun `with the compare on, an equal repeat replays the stored view when the cluster stores the template numbers`() {
        val templated = SandboxService(TemplateSizedCluster(FakeSandboxCluster()), settings, clock, CountingIds())
        val first = templated.start(request(requestKey = "key-a"))

        val repeat = templated.startReporting(request(requestKey = "key-a"), compareFields = { true })

        assertTrue(repeat.replayed)
        assertEquals(first, repeat.view)
    }

    @Test
    fun `a repeat of a start whose agent sandbox is gone gives the gone view and creates nothing`() {
        val stopping =
            SandboxService(cluster, settings, clock, ids, FakeArchivePort(), refills = Executor(Runnable::run))
        val first = stopping.start(request(requestKey = "key-a"))
        stopping.stop(first.id)
        val created = cluster.creates

        val repeat = stopping.start(request(requestKey = "key-a"))

        assertEquals(first.id, repeat.id)
        assertEquals(SandboxState.GONE, repeat.state)
        assertEquals(created, cluster.creates)
    }

    @Test
    fun `start with two different request keys gives two agent sandboxes`() {
        val first = service.start(request(requestKey = "key-a"))

        val second = service.start(request(requestKey = "key-b"))

        assertNotEquals(first.id, second.id)
        assertEquals(2, cluster.creates)
        assertEquals(2, cluster.list("growth").size)
    }

    @Test
    fun `start with the same request key in two suborgs gives two agent sandboxes`() {
        val inGrowth = service.start(request("growth", requestKey = "key-a"))

        val inFactory = service.start(request("factory", requestKey = "key-a"))

        assertNotEquals(inGrowth.id, inFactory.id)
        assertEquals("growth", inGrowth.suborg)
        assertEquals("factory", inFactory.suborg)
        assertEquals(2, cluster.creates)
    }

    @Test
    fun `start with no request key twice gives two agent sandboxes as before`() {
        val first = service.start(request())

        val second = service.start(request())

        assertNotEquals(first.id, second.id)
        assertEquals(2, cluster.creates)
        assertEquals(2, cluster.list("growth").size)
    }
}
