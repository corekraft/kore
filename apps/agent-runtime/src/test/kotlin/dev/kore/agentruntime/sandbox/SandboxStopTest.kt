package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class SandboxStopTest {
    private val now = Instant.parse("2026-12-21T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        quotas = mapOf("factory" to 8),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )

    private class CountingIds : SandboxIds {
        private var last = 0

        override fun next(): String = "sbx-new-${++last}"
    }

    private val cluster = FakeSandboxCluster()
    private val archive = FakeArchivePort()
    private val ids = CountingIds()
    private val inline = Executor(Runnable::run)
    private val service = SandboxService(
        cluster, settings, clock, ids, archive, WarmPool(cluster, settings, clock, ids), refills = inline,
    )

    private fun held(id: String, age: Duration = Duration.ZERO) {
        val spec = SandboxSpec(id, "factory", "lane", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 4))
        cluster.create(spec, "session-1", now - age)
    }

    private fun warm() = cluster.list("factory").filter { it.state == SandboxState.WARM }

    @Test
    fun `stop of a held agent sandbox archives it, and only a confirmed archive moves it to gone and deletes it`() {
        held("sbx-1")

        val view = service.stop("sbx-1")

        assertEquals(listOf("sbx-1"), archive.asked)
        assertEquals(SandboxState.GONE, view.state)
        assertNull(cluster.find("sbx-1"))
        assertEquals(SandboxState.GONE, service.get("sbx-1").state)
    }

    @Test
    fun `a failed archive leaves the agent sandbox in archiving and deletes nothing`() {
        held("sbx-1", age = Duration.ofHours(3))
        held("sbx-2", age = Duration.ofHours(3))
        archive.failing = setOf("sbx-1")
        val sweeper = ExpirySweeper(service, settings, clock)

        val unconfirmed = sweeper.sweep()

        assertEquals(SandboxState.ARCHIVING, cluster.find("sbx-1")?.state)
        assertNull(cluster.find("sbx-2"))
        assertEquals(listOf("sbx-1" to ARCHIVE_FAILED), unconfirmed.map { it.id to it.because })

        archive.failing = emptySet()
        sweeper.sweep()

        assertNull(cluster.find("sbx-1"))
        assertThrows(SandboxExpired::class.java) { service.get("sbx-1") }

        held("sbx-3")
        cluster.setState("sbx-3", SandboxState.ARCHIVING, "session-1")
        sweeper.sweep()

        assertNull(cluster.find("sbx-3"))
        assertEquals(SandboxState.GONE, service.get("sbx-3").state)
    }

    @Test
    fun `the refusal after a failed archive reads blocked, archive not confirmed, the agent sandbox stays`() {
        held("sbx-1")
        archive.failing = setOf("sbx-1")

        val refusal = assertThrows(ArchiveNotConfirmed::class.java) { service.stop("sbx-1") }

        assertEquals(
            "blocked: archive not confirmed for sbx-1, because the archive store did not confirm it; " +
                "the agent sandbox stays until it is; fix the archive and run stop again",
            refusal.message,
        )
    }

    @Test
    fun `a failed archive at the warning logs the agent sandbox and no reason from the archive`(output: CapturedOutput) {
        held("sbx-1")
        val leaking = SandboxService(
            cluster,
            settings,
            clock,
            ids,
            ArchivePort { ArchiveResult.Failed("made-up-value") },
            WarmPool(cluster, settings, clock, ids),
            refills = inline,
        )

        leaking.archiveAtWarning("sbx-1")

        assertTrue("archive at the warning of the agent sandbox sbx-1 is not confirmed" in output.all, output.all)
        assertFalse("made-up-value" in output.all, output.all)
    }

    @Test
    fun `stop again after a failed archive retries the archive and then ends the agent sandbox`() {
        held("sbx-1")
        archive.failing = setOf("sbx-1")
        assertThrows(ArchiveNotConfirmed::class.java) { service.stop("sbx-1") }
        archive.failing = emptySet()

        val view = service.stop("sbx-1")

        assertEquals(listOf("sbx-1", "sbx-1"), archive.asked)
        assertEquals(SandboxState.GONE, view.state)
        assertNull(cluster.find("sbx-1"))
    }

    @Test
    fun `stop of a gone agent sandbox answers the gone view and archives nothing`() {
        held("sbx-1")
        val first = service.stop("sbx-1")

        val again = service.stop("sbx-1")

        assertEquals(first, again)
        assertEquals(listOf("sbx-1"), archive.asked)
    }

    private fun creating(before: () -> Unit) = object : SandboxCluster by cluster {
        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
            before()
            return cluster.create(spec, holder, startedAt)
        }
    }

    private fun serviceOn(of: SandboxCluster, refills: Executor = inline) =
        SandboxService(of, settings, clock, ids, archive, refills = refills)

    private fun onThreads(threads: MutableList<Thread>) = Executor { threads.add(Thread.ofVirtual().start(it)) }

    private fun awaitParked(thread: Thread) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        val parked = setOf(Thread.State.WAITING, Thread.State.TIMED_WAITING)
        while (thread.isAlive && thread.state !in parked) {
            check(System.nanoTime() < deadline) { "the thread never waited" }
            Thread.onSpinWait()
        }
    }

    @Test
    fun `two ends in one suborg never fill its warm pool at the same time`() {
        held("sbx-1")
        held("sbx-2")
        val release = CountDownLatch(1)
        val entered = CountDownLatch(1)
        val running = AtomicInteger()
        val most = AtomicInteger()
        val slow = creating {
            most.accumulateAndGet(running.incrementAndGet(), ::maxOf)
            entered.countDown()
            release.await(5, TimeUnit.SECONDS)
            running.decrementAndGet()
        }
        val threads = mutableListOf<Thread>()
        val both = serviceOn(slow, onThreads(threads))

        both.stop("sbx-1")
        assertTrue(entered.await(5, TimeUnit.SECONDS))
        both.stop("sbx-2")
        awaitParked(threads.last())
        release.countDown()
        threads.forEach { assertTrue(it.join(Duration.ofSeconds(5))) }

        assertEquals(1, most.get())
        assertEquals(2, warm().size)
    }

    @Test
    fun `a shutdown waits for the refill that runs, and no refill starts after it`() {
        held("sbx-1")
        val release = CountDownLatch(1)
        val entered = CountDownLatch(1)
        val slow = creating {
            entered.countDown()
            release.await(5, TimeUnit.SECONDS)
        }
        val threads = mutableListOf<Thread>()
        val stopping = serviceOn(slow, onThreads(threads))
        stopping.stop("sbx-1")
        assertTrue(entered.await(5, TimeUnit.SECONDS))

        val shutdown = Thread.ofVirtual().start(stopping::stopRefills)
        awaitParked(shutdown)
        assertTrue(shutdown.isAlive)
        release.countDown()
        assertTrue(shutdown.join(Duration.ofSeconds(5)))
        assertEquals(2, warm().size)

        stopping.stop(warm().first().spec.id)
        threads.forEach { assertTrue(it.join(Duration.ofSeconds(5))) }

        assertEquals(1, warm().size)
    }

    @Test
    fun `stop answers gone when the refill of the warm pool fails, and the log names the cause`(
        output: CapturedOutput,
    ) {
        held("sbx-1")
        val full = creating { throw SandboxActionFailed("no worker has room") }

        val view = serviceOn(full).stop("sbx-1")

        assertEquals(SandboxState.GONE, view.state)
        assertNull(cluster.find("sbx-1"))
        assertTrue("The warm pool of the suborg factory is not filled again" in output.out, output.out)
        assertTrue("no worker has room" in output.out, output.out)
    }

    @Test
    fun `an expiry ends the agent sandbox when the refill of the warm pool fails`() {
        held("sbx-1", age = Duration.ofHours(3))
        val full = serviceOn(creating { throw SandboxActionFailed("no worker has room") })

        val unconfirmed = ExpirySweeper(full, settings, clock).sweep()

        assertTrue(unconfirmed.isEmpty())
        assertNull(cluster.find("sbx-1"))
    }

    @Test
    fun `stop answers before the warm pool is filled again`() {
        held("sbx-1")
        val later = mutableListOf<Runnable>()

        val view = serviceOn(cluster, Executor { later.add(it) }).stop("sbx-1")

        assertEquals(SandboxState.GONE, view.state)
        assertTrue(warm().isEmpty())
        later.forEach(Runnable::run)
        assertEquals(2, warm().size)
    }

    @Test
    fun `stop does not wait for a slow refill when the service is built with no executor`() {
        held("sbx-1")
        val release = CountDownLatch(1)
        val filled = CountDownLatch(2)
        val waitedInVain = AtomicBoolean()
        val slow = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
                if (!release.await(5, TimeUnit.SECONDS)) waitedInVain.set(true)
                return cluster.create(spec, holder, startedAt).also { filled.countDown() }
            }
        }

        val view = SandboxService(slow, settings, clock, ids, archive).stop("sbx-1")
        release.countDown()

        assertEquals(SandboxState.GONE, view.state)
        assertTrue(filled.await(10, TimeUnit.SECONDS))
        assertFalse(waitedInVain.get())
    }

    @Test
    fun `a stop of a gone agent sandbox fills the warm pool that an earlier refill did not`() {
        held("sbx-1")
        var down = true
        val retried = serviceOn(creating { check(!down) { "the cluster is down" } })
        retried.stop("sbx-1")
        down = false

        retried.stop("sbx-1")

        assertEquals(2, warm().size)
        assertEquals(listOf("sbx-1"), archive.asked)
    }
}
