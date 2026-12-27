package dev.kore.agentruntime.flags

import dev.openfeature.sdk.FeatureProvider
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import tools.jackson.databind.ObjectMapper
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

class AppFlagsRefreshTest {
    private val flag = "agent-runtime.sandbox-api"
    private val start: Instant = Instant.parse("2026-12-17T00:00:00Z")

    private fun answer(value: Boolean): String {
        val variant = if (value) "on" else "off"
        return "{\"key\":\"$flag\",\"value\":$value,\"reason\":\"TARGETING_MATCH\",\"variant\":\"$variant\",\"metadata\":{}}"
    }

    @Test
    fun `a refresh every 10 seconds with an injected clock fills the map`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(false))
            var now = start
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1") { now }
            assertFalse(flags.isOn(flag, "user-1"))

            stub.record(flag, 200, answer(true))
            now = now.plusSeconds(10)
            flags.refresh()

            assertTrue(flags.isOn(flag, "user-1"))
            assertEquals(2, stub.calls)
        }
    }

    @Test
    fun `an answer that is not JSON reads off, and the schedule goes on to the next answer`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(true))
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1")
            assertTrue(flags.isOn(flag, "user-1"))
            val task = scheduledTask(flags)

            stub.record(flag, 200, "<html>a proxy page</html>")
            task.run()
            assertFalse(flags.isOn(flag, "user-1"))

            stub.record(flag, 200, answer(true))
            task.run()
            assertTrue(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `a 503 with a body that is not JSON drops the last good answer, because the provider hides the status`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(true))
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1")
            assertTrue(flags.isOn(flag, "user-1"))

            stub.record(flag, 503, "<html>Service Unavailable</html>")
            flags.refresh()

            assertFalse(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `an error that is not of OpenFeature passes to the caller`() {
        val provider = Mockito.mock(FeatureProvider::class.java) { throw IllegalStateException("a defect") }

        assertThrows(IllegalStateException::class.java) { AppFlags(provider).isOn(flag, "user-1") }
    }

    private fun scheduledTask(flags: AppFlags): Runnable {
        val scheduler = Mockito.mock(ScheduledExecutorService::class.java)
        flags.startRefresh(scheduler)
        return Mockito.mockingDetails(scheduler).invocations.single().getArgument(0)
    }

    @Test
    fun `a refresh is scheduled every 10 seconds`() {
        val scheduler = Mockito.mock(ScheduledExecutorService::class.java)

        AppFlags.withOfrep("http://127.0.0.1:1", "key-1").startRefresh(scheduler)

        Mockito.verify(scheduler).scheduleAtFixedRate(
            Mockito.any(Runnable::class.java),
            Mockito.eq(10L),
            Mockito.eq(10L),
            Mockito.eq(TimeUnit.SECONDS),
        )
    }

    @Test
    fun `a stopped service keeps the last good answer for 15 minutes with an injected clock, then reads off`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(true))
            var now = start
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1") { now }
            assertTrue(flags.isOn(flag, "user-1"))

            stub.close()
            repeat(89) {
                now = now.plusSeconds(10)
                flags.refresh()
            }
            assertTrue(flags.isOn(flag, "user-1"))

            now = start.plus(Duration.ofMinutes(15))
            assertFalse(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `a 503 keeps the last good answer`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(true))
            var now = start
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1") { now }
            assertTrue(flags.isOn(flag, "user-1"))

            stub.record(flag, 503, "{}")
            now = now.plusSeconds(10)
            flags.refresh()

            assertEquals(2, stub.calls)
            assertTrue(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `a refresh request carries the targeting key and no other field`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(true))
            var now = start
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1") { now }
            flags.isOn(flag, "user-1")

            now = now.plusSeconds(10)
            flags.refresh()

            assertEquals(2, stub.sentBodies.size)
            val sent = ObjectMapper().readTree(stub.sentBodies.last())
            assertEquals("{\"context\":{\"targetingKey\":\"user-1\"}}", sent.toString())
        }
    }

    @Test
    fun `a slow service times out at 300 ms to connect and 500 ms to read`() {
        val options = AppFlags.ofrepOptions("http://127.0.0.1:1", "key-1")

        assertEquals(Duration.ofMillis(300), options.connectTimeout)
        assertEquals(Duration.ofMillis(500), options.requestTimeout)
    }

    @Test
    fun `a refresh of a slow service gives up at the read timeout and keeps the last good answer`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, answer(true))
            var now = start
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1") { now }
            assertTrue(flags.isOn(flag, "user-1"))

            stub.record(flag, 200, answer(false), delayMillis = 2_000L)
            now = now.plusSeconds(10)
            val started = System.nanoTime()
            flags.refresh()
            val elapsed = Duration.ofNanos(System.nanoTime() - started)

            assertTrue(elapsed < Duration.ofMillis(1_500), "refresh took $elapsed")
            assertTrue(flags.isOn(flag, "user-1"))
        }
    }
}
