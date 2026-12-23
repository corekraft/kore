package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxQuotaConcurrencyTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-21T08:00:00Z"), ZoneOffset.UTC)
    private val pool = Executors.newFixedThreadPool(4)
    private val patience = 10L

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        unmarkedStartEnabled = true,
        quotas = mapOf("factory" to 1, "growth" to 1),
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
        private val last = AtomicInteger()

        override fun next(): String = "sbx-${last.incrementAndGet()}"
    }

    private class SlowFirstCountCluster(private val inner: SandboxCluster) : SandboxCluster by inner {
        private val lists = AtomicInteger()
        private val secondCounted = CountDownLatch(1)

        override fun list(suborg: String): List<SandboxRecord> {
            val counted = inner.list(suborg)
            if (lists.incrementAndGet() == 1) {
                secondCounted.await(1, TimeUnit.SECONDS)
            } else {
                secondCounted.countDown()
            }
            return counted
        }
    }

    private class GatedCreateCluster(private val inner: SandboxCluster, private val gatedSuborg: String) :
        SandboxCluster by inner {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)

        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
            if (spec.suborg == gatedSuborg) {
                entered.countDown()
                release.await()
            }
            return inner.create(spec, holder, startedAt)
        }
    }

    private class FailingOnceCluster(private val inner: SandboxCluster) : SandboxCluster by inner {
        private val failed = AtomicInteger()

        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
            if (failed.getAndIncrement() == 0) throw IllegalStateException("the cluster refused the create")
            return inner.create(spec, holder, startedAt)
        }
    }

    private fun request(suborg: String, holder: String = "session-1") = SandboxRequest(
        suborg = suborg,
        lane = "agent-runtime-a6",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = holder,
        live = false,
    )

    @AfterEach
    fun stopThreads() {
        pool.shutdownNow()
    }

    @Test
    fun `two parallel starts of a suborg with one free place give one sandbox and one QuotaExceeded`() {
        val cluster = SlowFirstCountCluster(FakeSandboxCluster())
        val service = SandboxService(cluster, settings, clock, CountingIds())
        val ready = CountDownLatch(2)
        val go = CountDownLatch(1)
        val starts = listOf("session-1", "session-2").map { holder ->
            pool.submit<Throwable?> {
                ready.countDown()
                go.await()
                runCatching { service.start(request("factory", holder)) }.exceptionOrNull()
            }
        }
        assertTrue(ready.await(patience, TimeUnit.SECONDS))
        go.countDown()

        val outcomes = starts.map { it.get(patience, TimeUnit.SECONDS) }

        assertEquals(1, outcomes.count { it == null })
        assertEquals(1, outcomes.count { it is QuotaExceeded })
        assertEquals(1, cluster.list("factory").size)
    }

    @Test
    fun `parallel starts of two different suborgs do not wait for each other`() {
        val cluster = GatedCreateCluster(FakeSandboxCluster(), "growth")
        val service = SandboxService(cluster, settings, clock, CountingIds())
        val slow = pool.submit<SandboxView> { service.start(request("growth")) }
        assertTrue(cluster.entered.await(patience, TimeUnit.SECONDS))

        val other = pool.submit<SandboxView> { service.start(request("factory")) }

        val finished = other.get(patience, TimeUnit.SECONDS)
        assertEquals("factory", finished.suborg)
        assertFalse(slow.isDone)
        cluster.release.countDown()
        assertEquals("growth", slow.get(patience, TimeUnit.SECONDS).suborg)
    }

    @Test
    fun `a start that fails still releases the lock of its suborg`() {
        val cluster = FailingOnceCluster(FakeSandboxCluster())
        val service = SandboxService(cluster, settings, clock, CountingIds())
        val failed = pool.submit<SandboxView> { service.start(request("factory")) }
        val failure = runCatching { failed.get(patience, TimeUnit.SECONDS) }.exceptionOrNull()
        assertInstanceOf(ExecutionException::class.java, failure)
        assertInstanceOf(IllegalStateException::class.java, failure?.cause)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))

        val retried = pool.submit<SandboxView> { service.start(request("factory")) }

        assertEquals("factory", retried.get(patience, TimeUnit.SECONDS).suborg)
        assertEquals(1, cluster.list("factory").size)
    }
}
